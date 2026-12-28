import type { I18n } from '@lingui/core';
import { DEFAULT_LOCALE, type Locale, matchLocale } from '@rok/shared';
import { and, desc, eq, gt, isNotNull, lte } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor } from '../../i18n';
import { type AppMessage, type DiscordApi, DiscordApiError, type SentMessage } from '../../platform/discord';
import { captureError } from '../../platform/errors';
import { metrics } from '../../platform/metrics';
import { communityOf, type RoomService } from '../../platform/rooms';
import type { TimeSource } from '../../sessions/time';
import { bold, dayStats, type NameOf, podiumOf, tournamentLine } from '../interactions/feed';
import { type Launch, playNowRow } from '../interactions/launches';
import type { CommunityPlays } from '../interactions/plays';
import type { CommunityPlay } from '../interactions/schema';
import type { DailyBoards, DailyDayPlayer } from './boards';
import { podiumPng } from './card-images';
import { recapPng } from './recap';
import { dayNumberAt } from './schedule';
import { dailyCards, dailySummaries } from './schema';

/** At most one write of a play message per this long; the last change always lands. */
export const CARD_EDIT_GAP_MS = 15_000;
/**
 * How long after a launch its token is used. Discord takes it for 15 minutes; stopping a minute early
 * leaves room for a late debounced edit.
 */
export const CARD_TOKEN_MS = 14 * 60_000;
/** How often tokens past their time are wiped, from memory and the database (also once at start). */
export const TOKEN_SWEEP_MS = 2 * 60_000;
/** Discord's message length limit. */
const MAX_CONTENT = 2000;
/** Most tournament lines in a report, so a busy day stays a glance. */
const MAX_TOURNAMENTS = 3;

/** A launch whose token can still post in its community. */
interface LiveLaunch {
  token: string;
  expiresAt: number;
  locale: Locale;
}

/** The message a card became: only the launch token that posted it can edit it. */
interface Posted extends LiveLaunch {
  messageId: string;
}

/** A community's play message for one day, or the players waiting for one. */
interface Card {
  communityId: string;
  day: number;
  /** Who it names, in the order they started. */
  players: string[];
  /** How many of `players` the message in Discord already counts. */
  announced: number;
  /** Null until a launch token could post it. */
  posted: Posted | null;
  busy: boolean;
  /** Someone started while a write was running. */
  dirty: boolean;
  timer: unknown;
  lastWriteAt: number;
}

export interface DailyCardsDeps {
  db: Db;
  boards: DailyBoards;
  rooms: RoomService;
  discord: DiscordApi;
  time: TimeSource;
  plays: CommunityPlays;
}

/** "**Alice** and 2 others played the Daily quest", Wordle style: who played, never how it went. */
export function cardLine(i18n: I18n, lead: string, players: number): string {
  const others = players - 1;
  const name = bold(lead);
  return others === 0
    ? i18n._('{name} played the Daily quest', { name })
    : i18n._('{others, plural, one {{name} and # other played the Daily quest} other {{name} and # others played the Daily quest}}', {
        name,
        others,
      });
}

/**
 * Adds `items` to `lines`, at most `max` of them and only while the message stays within `room`
 * characters; what's left becomes one `more(left)` line.
 */
function addLines(lines: string[], items: readonly string[], max: number, room: number, more: (left: number) => string): void {
  let used = lines.reduce((n, line) => n + line.length + 1, 0);
  let shown = 0;
  for (const line of items) {
    if (shown === max || used + line.length + 1 > room) break;
    lines.push(line);
    used += line.length + 1;
    shown++;
  }
  if (shown < items.length) lines.push(more(items.length - shown));
}

const playerIds = (play: CommunityPlay) =>
  play.kind === 'game' ? [...play.winners, ...play.others] : play.winnerId ? [play.winnerId] : [];

/** What the daily report tells; see `summaryContent`. */
export interface SummaryInput {
  /** The day's plays, oldest first. */
  plays: readonly CommunityPlay[];
  /** The day's Daily quest players, best first. */
  daily: readonly DailyDayPlayer[];
  /** The community's Daily quest streak after that day, or how long it was when it ended; null when there's nothing to tell. */
  streak: { days: number; ended: boolean } | null;
}

/**
 * The daily report of the day before: games and players, top winners, the longest winning streak and
 * finished tournaments, the server's Daily quest streak, then a small Daily quest line. Discord users show as mentions (clickable names
 * that ping nobody: posts allow no pings), dev accounts by name.
 */
export function summaryContent(i18n: I18n, input: SummaryInput, nameOf: (userId: string) => string): string {
  const who: NameOf = (id) => (/^\d+$/.test(id) ? `<@${id}>` : bold(nameOf(id)));
  const stats = dayStats(input.plays);
  const lines = [
    `📊 ${bold(i18n._('Daily report'))}`,
    stats.games > 0
      ? i18n._('Yesterday in Rok: {games, plural, one {# game} other {# games}}, {players, plural, one {# player} other {# players}}', {
          games: stats.games,
          players: stats.players,
        })
      : i18n._("Here are yesterday's results:"),
  ];
  if (stats.winners.length > 0) {
    const names = stats.winners.map((w) =>
      i18n._('{name} ({wins, plural, one {# win} other {# wins}})', { name: who(w.id), wins: w.wins }),
    );
    lines.push(`🏆 ${i18n._('Top winners: {names}', { names: names.join(', ') })}`);
  }
  if (stats.streak) {
    lines.push(`🔥 ${i18n._('Longest streak: {name}, {wins} wins in a row', { name: who(stats.streak.id), wins: stats.streak.wins })}`);
  }
  addLines(
    lines,
    stats.finished.map((t) => tournamentLine(i18n, t, who)),
    MAX_TOURNAMENTS,
    MAX_CONTENT - 200,
    (left) => i18n._('{left, plural, one {and # more tournament} other {and # more tournaments}}', { left }),
  );
  if (input.streak) {
    const { days, ended } = input.streak;
    lines.push(
      ended
        ? `💔 ${i18n._('{days, plural, one {The server streak ended after # day} other {The server streak ended after # days}}', { days })}`
        : `🔥 ${i18n._('{days, plural, one {Server streak: # day} other {Server streak: # days}}', { days })}`,
    );
  }
  const [best] = input.daily;
  if (best) {
    const parts = [i18n._('Daily quest: {count} played', { count: input.daily.length })];
    if (best.status === 'won')
      parts.push(`${i18n._('best: {name}', { name: bold(best.user.name) })}${best.stars ? ` ${'⭐'.repeat(best.stars)}` : ''}`);
    lines.push(`-# 📅 ${parts.join(' · ')}`);
  }
  return lines.join('\n');
}

/**
 * Rok's own posts in Discord, sent without a bot: each is a follow-up of someone launching Rok, so it
 * works wherever Rok can be launched (servers with or without the app installed, DMs and group DMs).
 * There are two kinds. The play message says who played today's quest: starting the quest posts it with
 * the chat's newest launch token, and people who start while that token lasts join it. The daily report
 * goes out with the first launch of a day in a community that played the day before. Opening Rok posts
 * nothing else. Discord trouble is logged and never reaches a player's move.
 */
export class DailyCards {
  private readonly db: Db;
  private readonly boards: DailyBoards;
  private readonly rooms: RoomService;
  private readonly discord: DiscordApi;
  private readonly time: TimeSource;
  private readonly plays: CommunityPlays;
  /** The newest launch by community. Memory only: after a restart the next launch brings a token. */
  private readonly launches = new Map<string, LiveLaunch>();
  /** Today's card by community. */
  private readonly cards = new Map<string, Card>();
  private readonly running = new Set<Promise<unknown>>();
  private sweepTimer: unknown = null;
  private stopped = false;

  constructor(deps: DailyCardsDeps) {
    this.db = deps.db;
    this.boards = deps.boards;
    this.rooms = deps.rooms;
    this.discord = deps.discord;
    this.time = deps.time;
    this.plays = deps.plays;
    this.sweep();
  }

  /** Someone launched Rok in a Discord chat and Discord has the answer: post the report if it's due, and keep the token. */
  launched(launch: Launch): void {
    try {
      const now = this.time.now();
      const communityId = launch.guildId ?? launch.channelId;
      // Their quests count for this community's posts from now on.
      this.boards.noteMember(communityId, launch.userId, now);
      this.launches.set(communityId, { token: launch.token, expiresAt: now + CARD_TOKEN_MS, locale: launch.channelLocale });
      const day = dayNumberAt(now) - 1;
      this.track(this.postSummary(launch, communityId, day).catch((err: unknown) => warn(`Report for #${day} failed`, err)));
    } catch (err) {
      warn('Launch follow-ups skipped', err);
    }
  }

  /**
   * `userId` started `day`'s quest: name them in the play message of each community they play from.
   * Without a usable token they wait, and join the message of the next person to start there.
   */
  announce(userId: string, day: number): void {
    try {
      const rooms = this.rooms.roomsOfUser(userId).filter((r) => r.guildId || r.channelId);
      // Open in two channels of one server: still one message.
      for (const communityId of new Set(rooms.map(communityOf))) {
        const card = this.cardOf(communityId, day);
        if (card.players.includes(userId)) continue;
        card.players.push(userId);
        this.flush(card);
      }
    } catch (err) {
      warn('Play message skipped', err);
    }
  }

  stop(): void {
    this.stopped = true;
    this.time.clearTimeout(this.sweepTimer);
    this.sweepTimer = null;
    for (const card of this.cards.values()) this.time.clearTimeout(card.timer);
    this.cards.clear();
    this.launches.clear();
  }

  /**
   * Drops interaction tokens past their time, so none stays more than a sweep longer. Runs now and
   * then every TOKEN_SWEEP_MS until `stop`.
   */
  private sweep(): void {
    this.sweepTimer = this.time.setTimeout(() => this.sweep(), TOKEN_SWEEP_MS);
    try {
      const now = this.time.now();
      for (const [id, launch] of this.launches) if (launch.expiresAt <= now) this.launches.delete(id);
      const today = dayNumberAt(now);
      for (const [id, card] of this.cards) {
        const done = card.announced === card.players.length && (!card.posted || card.posted.expiresAt <= now);
        if (!card.busy && card.timer === null && (done || card.day < today)) this.cards.delete(id);
      }
      this.db
        .update(dailyCards)
        .set({ token: null })
        .where(and(isNotNull(dailyCards.token), lte(dailyCards.expiresAt, now)))
        .run();
    } catch (err) {
      warn('Launch token sweep skipped', err);
    }
  }

  /** Resolves once no Discord call or image render is in flight (tests). */
  async idle(): Promise<void> {
    while (this.running.size > 0) await Promise.all(this.running);
  }

  private track(job: Promise<unknown>): void {
    const run = job.finally(() => this.running.delete(run));
    this.running.add(run);
  }

  /** The community's card for `day`: in memory, else (after a restart) the message whose token still works, else a new one. */
  private cardOf(communityId: string, day: number): Card {
    const kept = this.cards.get(communityId);
    if (kept?.day === day) return kept;
    const row = this.db
      .select()
      .from(dailyCards)
      .where(
        and(
          eq(dailyCards.communityId, communityId),
          eq(dailyCards.day, day),
          isNotNull(dailyCards.token),
          // Cards from before play messages kept no players and told more: they stay as they are.
          isNotNull(dailyCards.playerIds),
          gt(dailyCards.expiresAt, this.time.now()),
        ),
      )
      .orderBy(desc(dailyCards.createdAt))
      .get();
    const players = row?.playerIds ?? [];
    const card: Card = {
      communityId,
      day,
      players: [...players],
      announced: players.length,
      posted: row?.token
        ? { messageId: row.messageId, token: row.token, expiresAt: row.expiresAt, locale: matchLocale(row.locale) ?? DEFAULT_LOCALE }
        : null,
      busy: false,
      dirty: false,
      timer: null,
      lastWriteAt: row?.updatedAt ?? Number.NEGATIVE_INFINITY,
    };
    this.cards.set(communityId, card);
    return card;
  }

  private flush(card: Card): void {
    if (this.stopped) return;
    if (card.busy) {
      card.dirty = true;
      return;
    }
    // A write is already waiting; it reads the latest players when it runs.
    if (card.timer !== null) return;
    const wait = card.lastWriteAt + CARD_EDIT_GAP_MS - this.time.now();
    if (wait > 0) {
      card.timer = this.time.setTimeout(() => {
        card.timer = null;
        this.flush(card);
      }, wait);
      return;
    }
    card.busy = true;
    card.dirty = false;
    this.track(
      this.write(card)
        .catch((err: unknown) => warn(`Play message for #${card.day} failed`, err))
        .finally(() => {
          card.busy = false;
          if (card.dirty) this.flush(card);
        }),
    );
  }

  /** Brings Discord up to date: edits the message while its token lasts, else posts one for the players no message named yet. */
  private async write(card: Card): Promise<void> {
    if (card.posted && this.time.now() >= card.posted.expiresAt) this.retire(card);
    if (card.posted && !(await this.edit(card, card.posted))) this.retire(card);
    if (!card.posted && card.players.length > 0) await this.post(card);
  }

  private message(card: Card, locale: Locale): AppMessage {
    const i18n = i18nFor(locale);
    const lead = card.players[0] as string;
    return {
      content: cardLine(i18n, this.plays.names([lead]).get(lead) ?? i18n._('Someone'), card.players.length),
      components: [playNowRow(locale)],
    };
  }

  /** False when the message can't be edited any more. */
  private async edit(card: Card, posted: Posted): Promise<boolean> {
    const count = card.players.length;
    let sent: SentMessage | null;
    try {
      card.lastWriteAt = this.time.now();
      sent = await this.discord.editFollowUp(posted.token, posted.messageId, this.message(card, posted.locale));
    } catch (err) {
      metrics.dailyCard('edit', failure(err));
      // 401: the token is no good any more; 403: Rok may no longer post there.
      if (err instanceof DiscordApiError && (err.status === 401 || err.status === 403)) return false;
      throw err;
    }
    metrics.dailyCard('edit', sent ? 'ok' : 'missing');
    // Not found: someone deleted the message.
    if (!sent) return false;
    card.announced = count;
    this.db
      .update(dailyCards)
      .set({ playerIds: card.players.slice(0, count), updatedAt: this.time.now() })
      .where(and(eq(dailyCards.communityId, card.communityId), eq(dailyCards.messageId, posted.messageId)))
      .run();
    return true;
  }

  private async post(card: Card): Promise<void> {
    const launch = this.launches.get(card.communityId);
    if (!launch || launch.expiresAt <= this.time.now()) return;
    const count = card.players.length;
    let sent: SentMessage | null;
    try {
      sent = await this.discord.followUp(launch.token, this.message(card, launch.locale));
    } catch (err) {
      metrics.dailyCard('post', failure(err));
      throw err;
    }
    metrics.dailyCard('post', sent ? 'ok' : 'missing');
    if (!sent) {
      // Discord no longer knows this launch: the players wait for the next one.
      if (this.launches.get(card.communityId) === launch) this.launches.delete(card.communityId);
      return;
    }
    const now = this.time.now();
    card.posted = { ...launch, messageId: sent.id };
    card.announced = count;
    card.lastWriteAt = now;
    const players = card.players.slice(0, count);
    this.db
      .insert(dailyCards)
      .values({
        communityId: card.communityId,
        messageId: sent.id,
        day: card.day,
        token: launch.token,
        expiresAt: launch.expiresAt,
        leadUserId: players[0] as string,
        playerIds: players,
        locale: launch.locale,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  /** The message can't be edited any more: drop its token, and keep only the players it didn't name for the next one. */
  private retire(card: Card): void {
    if (!card.posted) return;
    this.db
      .update(dailyCards)
      .set({ token: null })
      .where(and(eq(dailyCards.communityId, card.communityId), eq(dailyCards.messageId, card.posted.messageId)))
      .run();
    card.posted = null;
    card.players = card.players.slice(card.announced);
    card.announced = 0;
  }

  /**
   * Posts `day`'s report as a follow-up of this launch, once per community and only if someone there
   * played that day, a game or the Daily quest, or the server streak ended. The row is claimed first, and given back if the post
   * fails. The picture is the day's podium when someone won a game, else the Daily quest recap when
   * someone played it, else none.
   */
  private async postSummary(launch: Launch, communityId: string, day: number): Promise<void> {
    const plays = this.plays.ofDay(communityId, day);
    const daily = this.boards.dayPlayers(day, communityId);
    const streak = this.streakNews(communityId, day);
    // The end of a one-day streak alone isn't worth a post.
    if (plays.length === 0 && daily.length === 0 && !(streak?.ended && streak.days >= 2)) return;
    const claimed = this.db
      .insert(dailySummaries)
      .values({ communityId, day, postedAt: this.time.now() })
      .onConflictDoNothing()
      .run().changes;
    if (claimed === 0) return;
    const where = and(eq(dailySummaries.communityId, communityId), eq(dailySummaries.day, day));
    let sent: SentMessage | null;
    try {
      const locale = launch.channelLocale;
      const i18n = i18nFor(locale);
      const names = this.plays.names(plays.flatMap(playerIds));
      const nameOf = (id: string) => names.get(id) ?? i18n._('Someone');
      const input = { plays, daily, streak };
      const content = summaryContent(i18n, input, nameOf);
      const podium = podiumOf(dayStats(plays));
      const scope = launch.guildId ? 'server' : 'chat';
      let image: AppMessage['image'];
      if (podium) {
        const { places, streak, champion } = podium;
        const data = {
          day,
          games: podium.games,
          players: podium.players,
          places: places.map((p) => ({ name: nameOf(p.id), wins: p.wins, rank: p.rank })),
          streak: streak && { name: nameOf(streak.id), wins: streak.wins },
          champion: champion?.winnerId ? { name: nameOf(champion.winnerId), tournament: champion.name, format: champion.format } : null,
        };
        image = { png: await podiumPng(data, i18n), filename: 'podium.png' };
      } else if (daily.length > 0) {
        image = { png: await recapPng(this.boards.recapData(day, communityId, scope), locale), filename: 'recap.png' };
      }
      sent = await this.discord.followUp(launch.token, { content, components: [playNowRow(locale)], ...(image ? { image } : {}) });
    } catch (err) {
      metrics.dailyCard('summary', failure(err));
      this.db.delete(dailySummaries).where(where).run();
      throw err;
    }
    metrics.dailyCard('summary', sent ? 'ok' : 'missing');
    // Discord no longer knows this launch: the next one tries again.
    if (sent) this.db.update(dailySummaries).set({ messageId: sent.id }).where(where).run();
    else this.db.delete(dailySummaries).where(where).run();
  }

  /** The server streak for `day`'s report: its length, or its end if no report told it yet. */
  private streakNews(communityId: string, day: number): SummaryInput['streak'] {
    const streak = this.boards.streakAfter(communityId, day);
    if (!streak || streak.going) return streak && { days: streak.days, ended: false };
    const told = this.db
      .select({ day: dailySummaries.day })
      .from(dailySummaries)
      .where(and(eq(dailySummaries.communityId, communityId), gt(dailySummaries.day, streak.lastDay)))
      .get();
    return told ? { days: 0, ended: false } : { days: streak.days, ended: true };
  }
}

function failure(err: unknown): 'forbidden' | 'error' {
  return err instanceof DiscordApiError && (err.status === 401 || err.status === 403) ? 'forbidden' : 'error';
}

function warn(what: string, err: unknown): void {
  console.warn(`${what}:`, err instanceof Error ? err.message : err);
  // A dead token or lost access is routine; anything else is a bug or an outage.
  if (failure(err) === 'error') captureError(err, { job: 'daily-cards' });
}
