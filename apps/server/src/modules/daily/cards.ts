import type { I18n } from '@lingui/core';
import { DEFAULT_LOCALE, type Locale, matchLocale } from '@rok/shared';
import { and, desc, eq, gt, isNotNull, lte } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor } from '../../i18n';
import { type AppMessage, type DiscordApi, DiscordApiError } from '../../platform/discord';
import type { EventBus } from '../../platform/events';
import { metrics } from '../../platform/metrics';
import { communityOf, type RoomService } from '../../platform/rooms';
import type { TimeSource } from '../../sessions/time';
import { bold, dayStats, type LiveGame, liveLine, type NameOf, playLine, tournamentLine } from '../interactions/feed';
import { type Launch, playNowRow } from '../interactions/launches';
import type { CommunityPlays } from '../interactions/plays';
import type { CommunityPlay } from '../interactions/schema';
import type { DailyBoards, DailyDayPlayer } from './boards';
import { recapPng } from './recap';
import { dayNumberAt } from './schedule';
import { dailyCards, dailySummaries } from './schema';

/** At most one edit of a card per this long; the last change always lands. */
export const CARD_EDIT_GAP_MS = 15_000;
/**
 * How long after its launch a card is kept up to date. Discord takes edits with the launch's token for
 * 15 minutes; stopping a minute early leaves room for a slow render and a late debounced edit.
 */
export const CARD_TOKEN_MS = 14 * 60_000;
/** How often tokens past their card's time are wiped from the database (also once at start). */
export const TOKEN_SWEEP_MS = 2 * 60_000;
/** Discord's message length limit. */
const MAX_CONTENT = 2000;
/** Most lines per section, so a busy day stays a glance: games going on, today's results, yesterday's tournaments. */
const MAX_LIVE = 3;
const MAX_FEED = 8;
const MAX_TOURNAMENTS = 3;

/** A community's live card: a follow-up of one launch, edited with that launch's token. */
interface Card {
  communityId: string;
  day: number;
  messageId: string;
  token: string;
  expiresAt: number;
  /** Whose Daily quest changed last: named first on the Daily line. */
  leadUserId: string;
  /** The launcher's Discord name, heading the card (empty after a restart). */
  leadName: string;
  /** Language of the card's text: the launch's channel language. */
  locale: Locale;
  busy: boolean;
  /** A change arrived while a write was running. */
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
  events: EventBus;
  plays: CommunityPlays;
}

/** "**Alice** and 2 others are playing the Daily quest", Wordle style. */
export function cardLine(i18n: I18n, lead: string, players: readonly DailyDayPlayer[]): string {
  const others = Math.max(0, players.length - 1);
  const anyPlaying = players.some((p) => p.status === 'playing');
  const name = bold(lead);
  if (others === 0) {
    return anyPlaying ? i18n._('{name} is playing the Daily quest', { name }) : i18n._('{name} played the Daily quest', { name });
  }
  return anyPlaying
    ? i18n._(
        '{others, plural, one {{name} and # other are playing the Daily quest} other {{name} and # others are playing the Daily quest}}',
        { name, others },
      )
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

/** What the launch card shows; see `cardContent`. */
export interface CardInput {
  /** Who opened Rok; empty when not known. */
  launcher: string;
  /** Games being played right now, oldest first. */
  live: readonly LiveGame[];
  /** The day's plays, oldest first. */
  plays: readonly CommunityPlay[];
  /** The day's Daily quest players, best first. */
  daily: readonly DailyDayPlayer[];
  /** Whose Daily quest changed last. */
  dailyLeadId: string;
}

/**
 * The launch card: who opened Rok, the games going on, the day's results newest first (tournament
 * games are told by their tournament's lines), then a small Daily quest line.
 */
export function cardContent(i18n: I18n, input: CardInput, name: NameOf): string {
  const lead = input.daily.find((p) => p.user.id === input.dailyLeadId) ?? input.daily[0];
  const daily = `-# 📅 ${lead ? cardLine(i18n, lead.user.name, input.daily) : i18n._("Today's Daily quest is waiting!")}`;
  const lines = input.launcher ? [i18n._('{name} opened Rok.', { name: bold(input.launcher) })] : [];
  const feed = input.plays
    .filter((p) => p.kind !== 'game' || !p.tournament)
    .map((p) => playLine(i18n, p, name))
    .reverse();
  if (input.live.length === 0 && feed.length === 0) lines.push(i18n._('No games yet today. Come play!'));
  const room = MAX_CONTENT - daily.length - 1;
  addLines(
    lines,
    input.live.map((g) => liveLine(i18n, g, name)),
    MAX_LIVE,
    room,
    (left) => i18n._('{left, plural, one {and # more game going on} other {and # more games going on}}', { left }),
  );
  addLines(lines, feed, MAX_FEED, room, (left) => i18n._('and {left} more today', { left }));
  lines.push(daily);
  return lines.join('\n');
}

/** What the next-day summary tells; see `summaryContent`. */
export interface SummaryInput {
  /** The day's plays, oldest first. */
  plays: readonly CommunityPlay[];
  /** The day's Daily quest players, best first. */
  daily: readonly DailyDayPlayer[];
  /** The community's Daily quest streak in days. */
  streakDays: number;
}

/**
 * The next-day summary: games and players, top winners, the longest winning streak and finished
 * tournaments, then a small Daily quest line. Discord users show as mentions (clickable names that
 * ping nobody: posts allow no pings), dev accounts by name.
 */
export function summaryContent(i18n: I18n, input: SummaryInput, nameOf: (userId: string) => string): string {
  const who: NameOf = (id) => (/^\d+$/.test(id) ? `<@${id}>` : bold(nameOf(id)));
  const stats = dayStats(input.plays);
  const lines =
    stats.games > 0
      ? [
          `📊 ${i18n._('Yesterday in Rok: {games, plural, one {# game} other {# games}}, {players, plural, one {# player} other {# players}}', { games: stats.games, players: stats.players })}`,
        ]
      : [i18n._("Here are yesterday's results:")];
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
  const [best] = input.daily;
  if (best) {
    const parts = [i18n._('Daily quest: {count} played', { count: input.daily.length })];
    if (best.status === 'won')
      parts.push(`${i18n._('best: {name}', { name: bold(best.user.name) })}${best.stars ? ` ${'⭐'.repeat(best.stars)}` : ''}`);
    if (input.streakDays >= 2) parts.push(i18n._('{days} day streak 🔥', { days: input.streakDays }));
    lines.push(`-# 📅 ${parts.join(' · ')}`);
  }
  return lines.join('\n');
}

/**
 * Rok's posts in Discord about a community's play, sent without a bot: each is a follow-up of someone
 * launching Rok, so it works wherever Rok can be launched (servers with or without the app installed,
 * DMs and group DMs). A launch in a community with no live card posts the card, which then follows
 * what the community plays (games going on and finished, tournaments, the Daily quest) for as long as
 * the launch's token lasts; the first launch of a day in a community that played yesterday first posts
 * yesterday's summary, pinging its winners. Discord trouble is logged and never reaches a player's move.
 */
export class DailyCards {
  private readonly db: Db;
  private readonly boards: DailyBoards;
  private readonly rooms: RoomService;
  private readonly discord: DiscordApi;
  private readonly time: TimeSource;
  private readonly plays: CommunityPlays;
  /** Live cards by community, one each; a newer card replaces the older one. */
  private readonly cards = new Map<string, Card>();
  /** Communities whose new card is being posted right now. */
  private readonly posting = new Set<string>();
  private readonly running = new Set<Promise<unknown>>();
  private readonly unsubscribe: () => void;
  private sweepTimer: unknown = null;

  constructor(deps: DailyCardsDeps) {
    this.db = deps.db;
    this.boards = deps.boards;
    this.rooms = deps.rooms;
    this.discord = deps.discord;
    this.time = deps.time;
    this.plays = deps.plays;
    this.unsubscribe = deps.events.on('community.played', ({ communityId }) => this.changed(communityId));
    this.sweep();
  }

  /** Someone launched Rok in a Discord chat and Discord has the answer: send that chat's follow-ups. */
  launched(launch: Launch): void {
    try {
      const now = this.time.now();
      const day = dayNumberAt(now);
      const communityId = launch.guildId ?? launch.channelId;
      // Their quests count for this community's cards from now on.
      this.boards.noteMember(communityId, launch.userId, now);
      this.track(this.followUps(launch, communityId, day, now));
    } catch (err) {
      warn('Launch follow-ups skipped', err);
    }
  }

  /** `userId` started or played on in `day`'s quest: update the live cards of the communities they play from. */
  touch(userId: string, day: number): void {
    try {
      const now = this.time.now();
      if (day !== dayNumberAt(now)) return;
      const rooms = this.rooms.roomsOfUser(userId).filter((r) => r.guildId || r.channelId);
      if (rooms.length === 0) return;
      // The card lists the community's players, so make sure this one counts as one.
      this.boards.noteGuilds(userId, now);
      const touched = new Set<Card>();
      for (const room of rooms) {
        const card = this.liveCard(communityOf(room), day, now);
        // Open in two channels of one server: still one change.
        if (!card || touched.has(card)) continue;
        touched.add(card);
        card.leadUserId = userId;
        this.flush(card);
      }
    } catch (err) {
      warn('Launch card update skipped', err);
    }
  }

  stop(): void {
    this.unsubscribe();
    this.time.clearTimeout(this.sweepTimer);
    this.sweepTimer = null;
    for (const card of this.cards.values()) this.time.clearTimeout(card.timer);
    this.cards.clear();
  }

  /** A game started or ended in the community, or a tournament: its live card tells it. */
  private changed(communityId: string): void {
    try {
      const now = this.time.now();
      const card = this.liveCard(communityId, dayNumberAt(now), now);
      if (card) this.flush(card);
    } catch (err) {
      warn('Launch card update skipped', err);
    }
  }

  /**
   * Drops interaction tokens once their card stops being edited, so none stays in the database more
   * than a sweep past its time. Runs now and then every TOKEN_SWEEP_MS until `stop`.
   */
  private sweep(): void {
    this.sweepTimer = this.time.setTimeout(() => this.sweep(), TOKEN_SWEEP_MS);
    try {
      const now = this.time.now();
      for (const card of this.cards.values()) if (card.expiresAt <= now) this.forget(card);
      this.db
        .update(dailyCards)
        .set({ token: null })
        .where(and(isNotNull(dailyCards.token), lte(dailyCards.expiresAt, now)))
        .run();
    } catch (err) {
      warn('Launch card token sweep skipped', err);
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

  /** Yesterday's summary first, then today's card, so the chat reads top to bottom. */
  private async followUps(launch: Launch, communityId: string, day: number, launchedAt: number): Promise<void> {
    try {
      await this.postSummary(launch, communityId, day - 1);
    } catch (err) {
      warn(`Summary for #${day - 1} failed`, err);
    }
    if (this.liveCard(communityId, day, this.time.now()) || this.posting.has(communityId)) return;
    this.posting.add(communityId);
    try {
      await this.postCard(launch, communityId, day, launchedAt);
    } catch (err) {
      warn(`Launch card for #${day} failed`, err);
    } finally {
      this.posting.delete(communityId);
    }
  }

  /**
   * The community's live card for `day`: in memory, else (after a restart) the newest one in the
   * database whose token still works.
   */
  private liveCard(communityId: string, day: number, now: number): Card | null {
    let card = this.cards.get(communityId);
    if (card && card.expiresAt <= now) {
      this.forget(card);
      card = undefined;
    }
    if (!card) {
      const row = this.db
        .select()
        .from(dailyCards)
        .where(and(eq(dailyCards.communityId, communityId), isNotNull(dailyCards.token), gt(dailyCards.expiresAt, now)))
        .orderBy(desc(dailyCards.createdAt))
        .get();
      if (!row?.token) return null;
      card = {
        communityId,
        day: row.day,
        messageId: row.messageId,
        token: row.token,
        expiresAt: row.expiresAt,
        leadUserId: row.leadUserId,
        leadName: '',
        locale: matchLocale(row.locale) ?? DEFAULT_LOCALE,
        busy: false,
        dirty: false,
        timer: null,
        lastWriteAt: row.updatedAt,
      };
      this.cards.set(communityId, card);
    }
    return card.day === day ? card : null;
  }

  private cardMessage(card: Pick<Card, 'communityId' | 'day' | 'leadUserId' | 'leadName' | 'locale'>): AppMessage {
    const i18n = i18nFor(card.locale);
    const plays = this.plays.ofDay(card.communityId, card.day);
    const live = this.plays.live(card.communityId);
    const names = this.plays.names([...live.flatMap((g) => g.userIds), ...plays.flatMap(playerIds)]);
    const input = {
      launcher: card.leadName,
      live,
      plays,
      daily: this.boards.dayPlayers(card.day, card.communityId),
      dailyLeadId: card.leadUserId,
    };
    return {
      content: cardContent(i18n, input, (id) => bold(names.get(id) ?? i18n._('Someone'))),
      components: [playNowRow(card.locale)],
    };
  }

  private async postCard(launch: Launch, communityId: string, day: number, launchedAt: number): Promise<void> {
    const draft = { communityId, day, leadUserId: launch.userId, leadName: launch.name, locale: launch.channelLocale };
    let messageId: string | null;
    try {
      messageId = await this.discord.followUp(launch.token, this.cardMessage(draft));
    } catch (err) {
      metrics.dailyCard('post', failure(err));
      throw err;
    }
    metrics.dailyCard('post', messageId ? 'ok' : 'missing');
    if (!messageId) return;
    const now = this.time.now();
    const card: Card = {
      ...draft,
      messageId,
      token: launch.token,
      expiresAt: launchedAt + CARD_TOKEN_MS,
      busy: false,
      dirty: false,
      timer: null,
      lastWriteAt: now,
    };
    const older = this.cards.get(communityId);
    if (older) this.forget(older);
    this.db.transaction((tx) => {
      // One live card per community: older ones stop being edited (and their tokens are dropped).
      tx.update(dailyCards)
        .set({ token: null })
        .where(and(eq(dailyCards.communityId, communityId), isNotNull(dailyCards.token)))
        .run();
      tx.insert(dailyCards)
        .values({
          communityId,
          messageId,
          day,
          token: card.token,
          expiresAt: card.expiresAt,
          leadUserId: card.leadUserId,
          locale: card.locale,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    });
    this.cards.set(communityId, card);
  }

  /**
   * Posts `day`'s summary as a follow-up of this launch, once per community and only if someone played
   * there that day. The row is claimed first, and given back if the post fails. A day with only the
   * Daily quest gets its recap picture.
   */
  private async postSummary(launch: Launch, communityId: string, day: number): Promise<void> {
    const plays = this.plays.ofDay(communityId, day);
    const daily = this.boards.dayPlayers(day, communityId);
    if (plays.length === 0 && daily.length === 0) return;
    const claimed = this.db
      .insert(dailySummaries)
      .values({ communityId, day, postedAt: this.time.now() })
      .onConflictDoNothing()
      .run().changes;
    if (claimed === 0) return;
    const where = and(eq(dailySummaries.communityId, communityId), eq(dailySummaries.day, day));
    let messageId: string | null;
    try {
      const locale = launch.channelLocale;
      const i18n = i18nFor(locale);
      const names = this.plays.names(plays.flatMap(playerIds));
      const input = { plays, daily, streakDays: this.boards.serverStreak(communityId).days };
      const content = summaryContent(i18n, input, (id) => names.get(id) ?? i18n._('Someone'));
      const scope = launch.guildId ? 'server' : 'chat';
      const png = plays.length === 0 ? await recapPng(this.boards.recapData(day, communityId, scope), locale) : null;
      messageId = await this.discord.followUp(launch.token, {
        content,
        components: [playNowRow(locale)],
        ...(png ? { image: { png, filename: 'recap.png' } } : {}),
      });
    } catch (err) {
      metrics.dailyCard('summary', failure(err));
      this.db.delete(dailySummaries).where(where).run();
      throw err;
    }
    metrics.dailyCard('summary', messageId ? 'ok' : 'missing');
    // Discord no longer knows this launch: the next one tries again.
    if (messageId) this.db.update(dailySummaries).set({ messageId }).where(where).run();
    else this.db.delete(dailySummaries).where(where).run();
  }

  private flush(card: Card): void {
    if (card.busy) {
      card.dirty = true;
      return;
    }
    // An edit is already waiting; it reads the latest state when it runs.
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
      this.edit(card)
        .catch((err: unknown) => warn(`Launch card for #${card.day} failed`, err))
        .finally(() => {
          card.busy = false;
          card.lastWriteAt = this.time.now();
          if (card.dirty && this.cards.get(card.communityId) === card) this.flush(card);
        }),
    );
  }

  private async edit(card: Card): Promise<void> {
    // Past the token's time the card stays as it was; the community's next launch posts a new one.
    if (this.time.now() >= card.expiresAt || this.cards.get(card.communityId) !== card) {
      this.forget(card);
      return;
    }
    let edited: boolean;
    try {
      edited = await this.discord.editFollowUp(card.token, card.messageId, this.cardMessage(card));
    } catch (err) {
      metrics.dailyCard('edit', failure(err));
      // 401: the token is no good any more; 403: Rok may no longer post there.
      if (err instanceof DiscordApiError && (err.status === 401 || err.status === 403)) {
        this.retire(card);
        warn(`Launch card for #${card.day} can't be edited`, err);
        return;
      }
      throw err;
    }
    metrics.dailyCard('edit', edited ? 'ok' : 'missing');
    // Not found: someone deleted the card. The next launch posts a new one.
    if (!edited) {
      this.retire(card);
      return;
    }
    this.db
      .update(dailyCards)
      .set({ leadUserId: card.leadUserId, updatedAt: this.time.now() })
      .where(and(eq(dailyCards.communityId, card.communityId), eq(dailyCards.messageId, card.messageId)))
      .run();
  }

  /** The card can't be edited any more: forget it and drop its token. */
  private retire(card: Card): void {
    this.forget(card);
    this.db
      .update(dailyCards)
      .set({ token: null, updatedAt: this.time.now() })
      .where(and(eq(dailyCards.communityId, card.communityId), eq(dailyCards.messageId, card.messageId)))
      .run();
  }

  private forget(card: Card): void {
    this.time.clearTimeout(card.timer);
    card.timer = null;
    if (this.cards.get(card.communityId) === card) this.cards.delete(card.communityId);
  }
}

function failure(err: unknown): 'forbidden' | 'error' {
  return err instanceof DiscordApiError && (err.status === 401 || err.status === 403) ? 'forbidden' : 'error';
}

function warn(what: string, err: unknown): void {
  console.warn(`${what}:`, err instanceof Error ? err.message : err);
}
