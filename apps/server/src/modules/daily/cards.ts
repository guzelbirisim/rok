import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client';
import { type DiscordApi, DiscordApiError } from '../../platform/discord';
import { metrics } from '../../platform/metrics';
import { communityOf, type RoomService } from '../../platform/rooms';
import type { TimeSource } from '../../sessions/time';
import { playButton } from '../interactions/launches';
import type { DailyBoards, DailyDayPlayer } from './boards';
import { recapPng } from './recap';
import { dayNumberAt } from './schedule';
import { dailyChannelCards } from './schema';

/** At most one edit of a card per this long; the last change always lands. */
export const CARD_EDIT_GAP_MS = 15_000;
/** How often to look for a new day to summarize. */
export const SUMMARY_CHECK_MS = 60_000;
/** Discord's limits: message length and pinged users per message. */
const MAX_CONTENT = 2000;
const MAX_MENTIONS = 100;

const sentMessage = z.object({ id: z.string() });

/** One server's card for a day, being kept up to date: writes run one at a time, and edits wait out the gap. */
interface Card {
  /** `day:community` (the server). */
  key: string;
  day: number;
  guildId: string;
  /** Where the card is posted: the channel of the day's first player, or where the stored card already is. */
  channelId: string;
  /** Who made the latest change: named first on the card. */
  leadUserId: string;
  busy: boolean;
  /** A change arrived while a write was running. */
  dirty: boolean;
  timer: unknown;
  lastWriteAt: number;
}

export interface DailyChannelCardsDeps {
  db: Db;
  boards: DailyBoards;
  rooms: RoomService;
  discord: DiscordApi;
  time: TimeSource;
  /** The server answers Discord interactions, so Play now! buttons work. */
  interactions: boolean;
  publicUrl: string;
}

/** A message with the recap image attached, as Discord takes it. */
export function messageForm(payload: object, png: Buffer): FormData {
  const form = new FormData();
  form.set('payload_json', JSON.stringify({ ...payload, attachments: [{ id: 0, filename: 'recap.png' }] }));
  form.set('files[0]', new Blob([Uint8Array.from(png)], { type: 'image/png' }), 'recap.png');
  return form;
}

/** Discord markdown would style names like "_x_"; show them as typed. */
const plain = (name: string) => name.replace(/[\\*_~`|>[\]]/g, (c) => `\\${c}`);

/** "**Alice** and 2 others are playing the Daily quest", Wordle style. */
export function cardLine(lead: string, players: readonly DailyDayPlayer[]): string {
  const others = Math.max(0, players.length - 1);
  const anyPlaying = players.some((p) => p.status === 'playing');
  const verb = anyPlaying ? (others > 0 ? 'are playing' : 'is playing') : 'played';
  const and = others > 0 ? ` and ${others} ${others === 1 ? 'other' : 'others'}` : '';
  return `**${plain(lead)}**${and} ${verb} the Daily quest`;
}

/**
 * The next-day summary: an opener (with the server streak from 2 days), then players grouped by
 * result, best first. Returns the message text and the Discord ids it may ping.
 */
export function summaryContent(streakDays: number, players: readonly DailyDayPlayer[]): { content: string; mentions: string[] } {
  const opener =
    streakDays >= 2 ? `Your server is on a ${streakDays} day streak! 🔥 Here are yesterday's results:` : "Here are yesterday's results:";
  const groups: [string, (p: DailyDayPlayer) => boolean][] = [
    ['⭐⭐⭐', (p) => p.status === 'won' && p.stars === 3],
    ['⭐⭐', (p) => p.status === 'won' && p.stars === 2],
    ['⭐', (p) => p.status === 'won' && p.stars === 1],
    ['Cleared:', (p) => p.status === 'won' && p.stars === 0],
    ['Missed:', (p) => p.status === 'failed'],
    ['Still playing:', (p) => p.status === 'playing'],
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
  if (left > 0) lines.push(`and ${left} more`);
  return { content: lines.join('\n'), mentions };
}

/**
 * The bot's messages in Discord servers where people play the Daily quest: one "who's playing" card
 * per server per day, in the channel where the day's first player started and kept up to date as
 * anyone in the server plays, and the next day one summary there that pings them. Discord trouble is
 * logged and never reaches the player's move.
 */
export class DailyChannelCards {
  private readonly db: Db;
  private readonly boards: DailyBoards;
  private readonly rooms: RoomService;
  private readonly discord: DiscordApi;
  private readonly time: TimeSource;
  private readonly interactions: boolean;
  private readonly publicUrl: string;
  /** By `Card.key`. */
  private readonly cards = new Map<string, Card>();
  /** `day:channel` pairs where the bot may not post (403, 404): left alone for the day. */
  private readonly blocked = new Set<string>();
  private readonly running = new Set<Promise<unknown>>();
  private summaryTimer: unknown = null;
  private summarizing: Promise<void> | null = null;

  constructor(deps: DailyChannelCardsDeps) {
    this.db = deps.db;
    this.boards = deps.boards;
    this.rooms = deps.rooms;
    this.discord = deps.discord;
    this.time = deps.time;
    this.interactions = deps.interactions;
    this.publicUrl = deps.publicUrl;
  }

  /** `userId` started or played on in `day`'s quest: update the cards of the Discord servers they play from. */
  touch(userId: string, day: number): void {
    try {
      const now = this.time.now();
      if (day !== dayNumberAt(now)) return;
      const rooms = this.rooms.roomsOfUser(userId).filter((r) => r.guildId && r.channelId);
      if (rooms.length === 0) return;
      // The card lists the server's players, so make sure this one counts as one.
      this.boards.noteGuilds(userId, now);
      const touched = new Set<Card>();
      for (const room of rooms) {
        const key = `${day}:${communityOf(room)}`;
        let card = this.cards.get(key);
        if (!card) {
          // The day's first player picks the channel; one the bot can't post in doesn't count.
          if (this.blocked.has(`${day}:${room.channelId}`)) continue;
          card = {
            key,
            day,
            guildId: room.guildId!,
            channelId: room.channelId!,
            leadUserId: userId,
            busy: false,
            dirty: false,
            timer: null,
            lastWriteAt: -Infinity,
          };
          this.cards.set(key, card);
        }
        // Open in two channels of one server: still one change.
        if (touched.has(card)) continue;
        touched.add(card);
        card.leadUserId = userId;
        this.flush(card);
      }
    } catch (err) {
      warn('Daily card update skipped', err);
    }
  }

  /** Runs the summary check now and then every minute, until `stop`. */
  startSummaries(): void {
    const tick = () => {
      this.summaryTimer = this.time.setTimeout(tick, SUMMARY_CHECK_MS);
      void this.checkSummaries();
    };
    tick();
  }

  stop(): void {
    this.time.clearTimeout(this.summaryTimer);
    this.summaryTimer = null;
    for (const card of this.cards.values()) this.time.clearTimeout(card.timer);
    this.cards.clear();
  }

  /** Resolves once no Discord call or image render is in flight (tests). */
  async idle(): Promise<void> {
    while (this.running.size > 0 || this.summarizing) await Promise.all([...this.running, this.summarizing]);
  }

  /**
   * Posts yesterday's summary, once per server that had a card, in the card's channel. Older days
   * are skipped: after a long outage a stale summary would only confuse.
   */
  checkSummaries(): Promise<void> {
    this.summarizing ??= this.summarize().finally(() => {
      this.summarizing = null;
    });
    return this.summarizing;
  }

  private async summarize(): Promise<void> {
    const today = dayNumberAt(this.time.now());
    for (const [key, card] of this.cards) {
      if (card.day < today - 1 && !card.busy && card.timer === null) this.cards.delete(key);
    }
    for (const key of this.blocked) if (Number(key.split(':')[0]) < today) this.blocked.delete(key);
    let rows: (typeof dailyChannelCards.$inferSelect)[];
    try {
      rows = this.db
        .select()
        .from(dailyChannelCards)
        .where(and(eq(dailyChannelCards.day, today - 1), isNull(dailyChannelCards.summaryPostedAt)))
        .all();
    } catch (err) {
      warn('Daily summaries skipped', err);
      return;
    }
    for (const row of rows) {
      try {
        await this.postSummary(row.day, row.channelId, row.guildId);
      } catch (err) {
        // Left unmarked: the next check tries again.
        warn(`Daily summary for #${row.day} in ${row.channelId} failed`, err);
      }
    }
  }

  private async postSummary(day: number, channelId: string, guildId: string): Promise<void> {
    const players = this.boards.dayPlayers(day, guildId);
    if (players.length > 0) {
      const { content, mentions } = summaryContent(this.boards.serverStreak(guildId).days, players);
      const png = await recapPng(this.boards.recapData(day, guildId));
      const payload = { content, allowed_mentions: { parse: [], users: mentions }, components: this.buttons() };
      try {
        await this.discord.request(`/channels/${channelId}/messages`, { method: 'POST', body: messageForm(payload, png) });
        metrics.dailyCard('summary', 'ok');
      } catch (err) {
        metrics.dailyCard('summary', err instanceof DiscordApiError && err.status === 403 ? 'forbidden' : 'error');
        // The bot lost access to the channel: nothing to retry.
        if (!(err instanceof DiscordApiError && err.status === 403)) throw err;
        warn(`Daily summary for #${day} in ${channelId} not allowed`, err);
      }
    }
    this.db
      .update(dailyChannelCards)
      .set({ summaryPostedAt: this.time.now() })
      .where(and(eq(dailyChannelCards.day, day), eq(dailyChannelCards.guildId, guildId)))
      .run();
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
    const run = this.write(card)
      .catch((err: unknown) => warn(`Daily card for #${card.day} in ${card.channelId} failed`, err))
      .finally(() => {
        card.busy = false;
        card.lastWriteAt = this.time.now();
        this.running.delete(run);
        if (card.dirty && this.cards.get(card.key) === card) this.flush(card);
      });
    this.running.add(run);
  }

  private async write(card: Card): Promise<void> {
    const where = and(eq(dailyChannelCards.day, card.day), eq(dailyChannelCards.guildId, card.guildId));
    const row = this.db.select().from(dailyChannelCards).where(where).get();
    // The server's card stays where it is (also after a restart), unless the bot may no longer post there.
    if (row && !this.blocked.has(`${card.day}:${row.channelId}`)) card.channelId = row.channelId;
    const players = this.boards.dayPlayers(card.day, card.guildId);
    const lead = players.find((p) => p.user.id === card.leadUserId) ?? players[0];
    if (!lead) return;
    const payload = { content: cardLine(lead.user.name, players), allowed_mentions: { parse: [] }, components: this.buttons() };
    const png = await recapPng(this.boards.recapData(card.day, card.guildId));
    const now = this.time.now();
    try {
      if (row?.messageId && row.channelId === card.channelId) {
        const edited = await this.discord.request(`/channels/${card.channelId}/messages/${row.messageId}`, {
          method: 'PATCH',
          body: messageForm(payload, png),
        });
        metrics.dailyCard('edit', edited === null ? 'missing' : 'ok');
        // null is a 404: someone deleted the card. The next change posts a new one.
        this.db
          .update(dailyChannelCards)
          .set(edited === null ? { messageId: null, updatedAt: now } : { updatedAt: now })
          .where(where)
          .run();
        return;
      }
      const sent = sentMessage.safeParse(
        await this.discord.request(`/channels/${card.channelId}/messages`, { method: 'POST', body: messageForm(payload, png) }),
      );
      metrics.dailyCard('post', sent.success ? 'ok' : 'missing');
      // A 404 here means the bot can't see the channel at all.
      if (!sent.success) {
        this.block(card);
        return;
      }
      this.db
        .insert(dailyChannelCards)
        .values({
          day: card.day,
          channelId: card.channelId,
          guildId: card.guildId,
          messageId: sent.data.id,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [dailyChannelCards.day, dailyChannelCards.guildId],
          set: { channelId: card.channelId, messageId: sent.data.id, updatedAt: now },
        })
        .run();
    } catch (err) {
      metrics.dailyCard(
        row?.messageId && row.channelId === card.channelId ? 'edit' : 'post',
        err instanceof DiscordApiError && err.status === 403 ? 'forbidden' : 'error',
      );
      if (err instanceof DiscordApiError && err.status === 403) {
        this.block(card);
        warn(`Daily card for #${card.day} in ${card.channelId} not allowed`, err);
        return;
      }
      throw err;
    }
  }

  /** Stops posting in this channel for the day; the server's next change posts its card elsewhere. */
  private block(card: Card): void {
    this.blocked.add(`${card.day}:${card.channelId}`);
    this.time.clearTimeout(card.timer);
    this.cards.delete(card.key);
  }

  private buttons(): object[] {
    const button = playButton({ interactions: this.interactions, publicUrl: this.publicUrl, path: '/daily', linkLabel: 'Play the quest' });
    return button ? [{ type: 1, components: [button] }] : [];
  }
}

function warn(what: string, err: unknown): void {
  console.warn(`${what}:`, err instanceof Error ? err.message : err);
}
