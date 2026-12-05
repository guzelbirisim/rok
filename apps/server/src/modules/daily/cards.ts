import type { I18n } from '@lingui/core';
import { DEFAULT_LOCALE, type Locale, matchLocale } from '@rok/shared';
import { and, desc, eq, gt, isNotNull, isNull, lte } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor } from '../../i18n';
import { type AppMessage, type DiscordApi, DiscordApiError } from '../../platform/discord';
import { metrics } from '../../platform/metrics';
import { communityOf, type RoomService } from '../../platform/rooms';
import type { TimeSource } from '../../sessions/time';
import { type Launch, playNowRow } from '../interactions/launches';
import type { DailyBoards, DailyDayPlayer } from './boards';
import { recapPng } from './recap';
import { dayNumberAt } from './schedule';
import { dailyCards, dailyChannelCards, dailySummaries } from './schema';

/** At most one edit of a card per this long; the last change always lands. */
export const CARD_EDIT_GAP_MS = 15_000;
/**
 * How long after its launch a card is kept up to date. Discord takes edits with the launch's token for
 * 15 minutes; stopping a minute early leaves room for a slow render and a late debounced edit.
 */
export const CARD_TOKEN_MS = 14 * 60_000;
/** How often tokens past their card's time are wiped from the database (also once at start). */
export const TOKEN_SWEEP_MS = 2 * 60_000;
/** Discord's limits: message length and pinged users per message. */
const MAX_CONTENT = 2000;
const MAX_MENTIONS = 100;

/** Where a card or summary is posted: a server, or a DM or group DM ("chat"). */
type Place = 'server' | 'chat';

/** A community's live card: a follow-up of one launch, edited with that launch's token. */
interface Card {
  communityId: string;
  place: Place;
  day: number;
  messageId: string;
  token: string;
  expiresAt: number;
  /** Who made the latest change: named first on the card. */
  leadUserId: string;
  /** The launcher's Discord name, for the card made before they played (empty after a restart). */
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
}

/** Discord markdown would style names like "_x_"; show them as typed. */
const plain = (name: string) => name.replace(/[\\*_~`|>[\]]/g, (c) => `\\${c}`);

/** "**Alice** and 2 others are playing the Daily quest", Wordle style. */
export function cardLine(i18n: I18n, lead: string, players: readonly DailyDayPlayer[]): string {
  const others = Math.max(0, players.length - 1);
  const anyPlaying = players.some((p) => p.status === 'playing');
  const name = `**${plain(lead)}**`;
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
 * The card's text. Once the lead plays they head the line; someone who only opened Rok so far is
 * named before the day's players, or before an invitation when nobody played yet.
 */
export function cardContent(i18n: I18n, leadUserId: string, leadName: string, players: readonly DailyDayPlayer[]): string {
  const lead = players.find((p) => p.user.id === leadUserId);
  if (lead) return cardLine(i18n, lead.user.name, players);
  const first = players[0];
  const line = first ? cardLine(i18n, first.user.name, players) : i18n._("Today's Daily quest is waiting!");
  return leadName ? `${i18n._('{name} opened Rok.', { name: `**${plain(leadName)}**` })} ${line}` : line;
}

/**
 * The next-day summary: an opener (with the streak from 2 days), then players grouped by result, best
 * first. Returns the message text and the Discord ids it may ping.
 */
export function summaryContent(
  i18n: I18n,
  streakDays: number,
  players: readonly DailyDayPlayer[],
  place: Place = 'server',
): { content: string; mentions: string[] } {
  const opener =
    streakDays < 2
      ? i18n._("Here are yesterday's results:")
      : place === 'server'
        ? i18n._("Your server is on a {days} day streak! 🔥 Here are yesterday's results:", { days: streakDays })
        : i18n._("Your chat is on a {days} day streak! 🔥 Here are yesterday's results:", { days: streakDays });
  const groups: [string, (p: DailyDayPlayer) => boolean][] = [
    ['⭐⭐⭐', (p) => p.status === 'won' && p.stars === 3],
    ['⭐⭐', (p) => p.status === 'won' && p.stars === 2],
    ['⭐', (p) => p.status === 'won' && p.stars === 1],
    [i18n._('Cleared:'), (p) => p.status === 'won' && p.stars === 0],
    [i18n._('Missed:'), (p) => p.status === 'failed'],
    [i18n._('Still playing:'), (p) => p.status === 'playing'],
  ];
  const mentions: string[] = [];
  const lines = [opener];
  let length = opener.length;
  let left = players.length;
  // Room for the "and N more" line.
  const budget = MAX_CONTENT - 40;
  for (const [label, test] of groups) {
    let line = '';
    for (const p of players.filter(test)) {
      // Discord users get pinged; anyone else (dev accounts) is named.
      const ping = /^\d+$/.test(p.user.id) && mentions.length < MAX_MENTIONS;
      const name = ping ? `<@${p.user.id}>` : `**${plain(p.user.name)}**`;
      const next = `${line || label} ${name}`;
      if (length + 1 + next.length > budget) break;
      line = next;
      left--;
      if (ping) mentions.push(p.user.id);
    }
    if (line) {
      lines.push(line);
      length += 1 + line.length;
    }
  }
  if (left > 0) lines.push(i18n._('and {left} more', { left }));
  return { content: lines.join('\n'), mentions };
}

/**
 * Rok's Daily quest messages in Discord, sent without a bot: each is a follow-up of someone launching
 * Rok, so it works wherever Rok can be launched (servers with or without the app installed, DMs and
 * group DMs). A launch in a community with no live card posts the "who's playing" card, which then
 * follows everyone's progress for as long as the launch's token lasts; the first launch of a day in a
 * community that played yesterday first posts yesterday's summary, pinging the players. Discord
 * trouble is logged and never reaches a player's move.
 */
export class DailyCards {
  private readonly db: Db;
  private readonly boards: DailyBoards;
  private readonly rooms: RoomService;
  private readonly discord: DiscordApi;
  private readonly time: TimeSource;
  /** Live cards by community, one each; a newer card replaces the older one. */
  private readonly cards = new Map<string, Card>();
  /** Communities whose new card is being posted right now. */
  private readonly posting = new Set<string>();
  private readonly running = new Set<Promise<unknown>>();
  private sweepTimer: unknown = null;

  constructor(deps: DailyCardsDeps) {
    this.db = deps.db;
    this.boards = deps.boards;
    this.rooms = deps.rooms;
    this.discord = deps.discord;
    this.time = deps.time;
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
      this.track(this.followUps(launch, communityId, launch.guildId ? 'server' : 'chat', day, now));
    } catch (err) {
      warn('Daily launch follow-ups skipped', err);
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
        const card = this.liveCard(communityOf(room), room.guildId ? 'server' : 'chat', day, now);
        // Open in two channels of one server: still one change.
        if (!card || touched.has(card)) continue;
        touched.add(card);
        card.leadUserId = userId;
        this.flush(card);
      }
    } catch (err) {
      warn('Daily card update skipped', err);
    }
  }

  stop(): void {
    this.time.clearTimeout(this.sweepTimer);
    this.sweepTimer = null;
    for (const card of this.cards.values()) this.time.clearTimeout(card.timer);
    this.cards.clear();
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
      warn('Daily card token sweep skipped', err);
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
  private async followUps(launch: Launch, communityId: string, place: Place, day: number, launchedAt: number): Promise<void> {
    try {
      await this.postSummary(launch, communityId, place, day - 1);
    } catch (err) {
      warn(`Daily summary for #${day - 1} failed`, err);
    }
    if (this.liveCard(communityId, place, day, this.time.now()) || this.posting.has(communityId)) return;
    this.posting.add(communityId);
    try {
      await this.postCard(launch, communityId, place, day, launchedAt);
    } catch (err) {
      warn(`Daily card for #${day} failed`, err);
    } finally {
      this.posting.delete(communityId);
    }
  }

  /**
   * The community's live card for `day`: in memory, else (after a restart) the newest one in the
   * database whose token still works.
   */
  private liveCard(communityId: string, place: Place, day: number, now: number): Card | null {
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
        place,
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

  private async cardMessage(card: Pick<Card, 'communityId' | 'place' | 'day' | 'leadUserId' | 'leadName' | 'locale'>): Promise<AppMessage> {
    const players = this.boards.dayPlayers(card.day, card.communityId);
    return {
      content: cardContent(i18nFor(card.locale), card.leadUserId, card.leadName, players),
      components: [playNowRow('/daily', card.locale)],
      image: { png: await this.recap(card.day, card.communityId, card.place, card.locale), filename: 'recap.png' },
    };
  }

  /** The recap image of a community's day, as the card and the summary show it. */
  private recap(day: number, communityId: string, place: Place, locale: Locale): Promise<Buffer> {
    return recapPng(this.boards.recapData(day, communityId, place), locale);
  }

  private async postCard(launch: Launch, communityId: string, place: Place, day: number, launchedAt: number): Promise<void> {
    const draft = { communityId, place, day, leadUserId: launch.userId, leadName: launch.name, locale: launch.channelLocale };
    const message = await this.cardMessage(draft);
    let messageId: string | null;
    try {
      messageId = await this.discord.followUp(launch.token, message);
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
   * Posts `day`'s summary as a follow-up of this launch, once per community: only where Rok had a card
   * that day and someone played it. The row is claimed first, and given back if the post fails.
   */
  private async postSummary(launch: Launch, communityId: string, place: Place, day: number): Promise<void> {
    if (!this.hadCard(communityId, day)) return;
    const players = this.boards.dayPlayers(day, communityId);
    if (players.length === 0) return;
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
      const { content, mentions } = summaryContent(i18nFor(locale), this.boards.serverStreak(communityId).days, players, place);
      const png = await this.recap(day, communityId, place, locale);
      messageId = await this.discord.followUp(launch.token, {
        content,
        pings: mentions,
        components: [playNowRow('/daily', locale)],
        image: { png, filename: 'recap.png' },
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

  /** Rok had a card in the community that day: posted by a launch, or by the old bot (unless it already summarized it). */
  private hadCard(communityId: string, day: number): boolean {
    const card = this.db
      .select({ day: dailyCards.day })
      .from(dailyCards)
      .where(and(eq(dailyCards.communityId, communityId), eq(dailyCards.day, day)))
      .get();
    if (card) return true;
    const legacy = this.db
      .select({ day: dailyChannelCards.day })
      .from(dailyChannelCards)
      .where(and(eq(dailyChannelCards.guildId, communityId), eq(dailyChannelCards.day, day), isNull(dailyChannelCards.summaryPostedAt)))
      .get();
    return legacy !== undefined;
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
        .catch((err: unknown) => warn(`Daily card for #${card.day} failed`, err))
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
    const message = await this.cardMessage(card);
    let edited: boolean;
    try {
      edited = await this.discord.editFollowUp(card.token, card.messageId, message);
    } catch (err) {
      metrics.dailyCard('edit', failure(err));
      // 401: the token is no good any more; 403: Rok may no longer post there.
      if (err instanceof DiscordApiError && (err.status === 401 || err.status === 403)) {
        this.retire(card);
        warn(`Daily card for #${card.day} can't be edited`, err);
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
