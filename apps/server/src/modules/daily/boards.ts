import {
  type DailyEntryResult,
  type DailyHistory,
  type DailyHistoryDay,
  type DailyLeaderboard,
  type DailyLeaderboardEntry,
  type DailyServerStreak,
  type DailyStarBoard,
  type DailyStarEntry,
  type DailyStatus,
  type PublicUser,
  QUEST_STAR_MOVES,
  type QuestStars,
  questStars,
} from '@rok/shared';
import { and, asc, count, desc, eq, gt, gte, inArray, lt, lte, ne, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { UserError } from '../../i18n';
import type { RoomService } from '../../platform/rooms';
import type { UsersService } from '../users/service';
import { decodeQuality } from './quality';
import { RECAP_ROWS, type RecapData } from './recap';
import { dayNumberAt, dayStartMs, utcDate, weekdayOf } from './schedule';
import { dailyAttempts, dailyGuildMembers } from './schema';
import { bestStreakOf, serverRunOf, streakOf } from './scoring';

type AttemptRow = typeof dailyAttempts.$inferSelect;
const a = dailyAttempts;
/** 1 for a won attempt, 0 otherwise: the leaderboard's first sort key. */
const WON = sql<number>`(${a.status} = 'won')`;
const [THREE, TWO, ONE] = QUEST_STAR_MOVES;
/** questStars in SQL, for sums over many attempts (the safety net caps a win at 2). */
const STARS = sql<number>`(case when ${a.status} != 'won' then 0 when ${a.playerMoves} <= ${THREE} and not ${a.safetyNetUsed} then 3 when ${a.playerMoves} <= ${TWO} then 2 when ${a.playerMoves} <= ${ONE} then 1 else 0 end)`;

const dateOf = (day: number) => utcDate(dayStartMs(day));

/** A day board is shared this long by everyone polling it (the viewer's own row is always current). */
const BOARD_CACHE_MS = 10_000;
/** Membership of a community is written down at most this often per person (`noteMember`). */
const NOTE_EVERY_MS = 60 * 60_000;

/** The part of a day board that is the same for everyone looking at it. */
type SharedBoard = Pick<DailyLeaderboard, 'entries' | 'playing' | 'finishedCount' | 'clearedCount' | 'playingCount' | 'serverStreak'>;

export interface DailyBoardsDeps {
  db: Db;
  users: UsersService;
  rooms: RoomService;
  now: () => number;
  /** Rows on a board; the viewer's own row is always included. */
  size: number;
}

/**
 * The read side of the daily quest: day boards with hidden results, star boards (weekly and all
 * time), server streaks, a player's history and the channel recap's data.
 */
export class DailyBoards {
  private readonly db: Db;
  private readonly users: UsersService;
  private readonly rooms: RoomService;
  private readonly now: () => number;
  private readonly size: number;
  /** Day boards by scope, day and whether results show; cleared when an attempt or membership changes. */
  private readonly boards = new Map<string, { at: number; board: SharedBoard }>();
  /** When each `community:user` was last written down. */
  private readonly noted = new Map<string, number>();

  constructor(deps: DailyBoardsDeps) {
    this.db = deps.db;
    this.users = deps.users;
    this.rooms = deps.rooms;
    this.now = deps.now;
    this.size = deps.size;
  }

  /**
   * Remembers the Discord communities the user is playing from (verified rooms only): servers for the
   * per-server boards, and DM or group DM channels for their "who's playing" cards.
   */
  noteGuilds(userId: string, now: number): void {
    const communities = new Set(this.rooms.roomsOfUser(userId).flatMap((r) => r.guildId ?? r.channelId ?? []));
    for (const community of communities) this.noteMember(community, userId, now);
  }

  /** `userId` opened Rok in `communityId`: their quests show on its cards and summaries. */
  noteMember(communityId: string, userId: string, now: number): void {
    const key = `${communityId}:${userId}`;
    // Boards poll every few seconds; once an hour is plenty to keep the row.
    if (now - (this.noted.get(key) ?? Number.NEGATIVE_INFINITY) < NOTE_EVERY_MS) return;
    if (this.noted.size > 100_000) this.noted.clear();
    this.noted.set(key, now);
    this.db
      .insert(dailyGuildMembers)
      .values({ guildId: communityId, userId, seenAt: now })
      .onConflictDoUpdate({ target: [dailyGuildMembers.guildId, dailyGuildMembers.userId], set: { seenAt: now } })
      .run();
    this.changed();
  }

  /** An attempt or a community's members changed: day boards are worked out afresh. */
  changed(): void {
    this.boards.clear();
  }

  /** The server of the user's current verified Discord room, if any. */
  guildOf(userId: string): string | null {
    return this.rooms.roomsOfUser(userId).find((r) => r.guildId)?.guildId ?? null;
  }

  /** The guild a 'guild' board is for (PRECONDITION_FAILED outside a Discord server), or null for 'global'. */
  scopeGuild(viewer: PublicUser, scope: 'guild' | 'global'): string | null {
    if (scope === 'global') return null;
    const guildId = this.guildOf(viewer.id);
    if (!guildId) throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Open Rok in a Discord server to see its board');
    return guildId;
  }

  private inGuild(guildId: string | null): SQL | undefined {
    return guildId === null ? undefined : inArray(a.userId, this.membersOf(guildId));
  }

  /** The people who opened Rok in a community, as a subquery for `inArray`. */
  membersOf(guildId: string) {
    return this.db.select({ userId: dailyGuildMembers.userId }).from(dailyGuildMembers).where(eq(dailyGuildMembers.guildId, guildId));
  }

  private attempt(userId: string, day: number): AttemptRow | undefined {
    return this.db
      .select()
      .from(a)
      .where(and(eq(a.userId, userId), eq(a.day, day)))
      .get();
  }

  /**
   * Whether `userId` may see the results of `day`: once they finished it, or once it is a past day
   * they can no longer play (never started, so they can't anymore).
   */
  revealedTo(userId: string, day: number): boolean {
    const mine = this.attempt(userId, day);
    if (mine) return mine.status !== 'playing';
    return day < dayNumberAt(this.now());
  }

  /**
   * Finished attempts of one day (default today): the top `size` plus the viewer's own rank. Until
   * the viewer finished that day, rows carry names and status only, in finishing order.
   */
  leaderboard(viewer: PublicUser, scope: 'guild' | 'global', number?: number): DailyLeaderboard {
    const now = this.now();
    const today = dayNumberAt(now);
    const day = number ?? today;
    this.noteGuilds(viewer.id, now);
    const guildId = this.scopeGuild(viewer, scope);
    const revealed = this.revealedTo(viewer.id, day);
    const shared = this.sharedBoard(day, guildId, revealed, now);
    const myTop = shared.entries.find((e) => e.user.id === viewer.id);
    const finished = this.finishedOn(day, guildId);
    const mine = myTop
      ? undefined
      : this.db
          .select()
          .from(a)
          .where(and(finished, eq(a.userId, viewer.id)))
          .get();
    const me = myTop ?? (mine ? this.entry(mine, viewer, this.rankOf(mine, finished), true) : null);
    return { number: day, date: dateOf(day), scope, revealed, me, ...shared };
  }

  /** The day board everyone in a scope shares, kept BOARD_CACHE_MS (or until an attempt changes). */
  private sharedBoard(day: number, guildId: string | null, revealed: boolean, now: number): SharedBoard {
    const key = `${guildId ?? ''}:${day}:${revealed ? 1 : 0}`;
    const cached = this.boards.get(key);
    if (cached && now - cached.at < BOARD_CACHE_MS) return cached.board;
    const { entries, finished } = this.dayEntries(day, guildId, revealed, this.size);
    const [counts] = this.db
      .select({ finished: count(), cleared: sql<number>`coalesce(sum(${WON}), 0)`.mapWith(Number) })
      .from(a)
      .where(finished)
      .all();
    const [playing] = this.db
      .select({ n: count() })
      .from(a)
      .where(and(eq(a.day, day), eq(a.status, 'playing'), this.inGuild(guildId)))
      .all();
    const board: SharedBoard = {
      entries,
      playing: this.playing(day, guildId),
      finishedCount: counts?.finished ?? 0,
      clearedCount: counts?.cleared ?? 0,
      playingCount: playing?.n ?? 0,
      serverStreak: guildId ? this.serverStreak(guildId) : null,
    };
    this.boards.set(key, { at: now, board });
    return board;
  }

  private finishedOn(day: number, guildId: string | null): SQL | undefined {
    return and(eq(a.day, day), ne(a.status, 'playing'), this.inGuild(guildId));
  }

  private dayEntries(day: number, guildId: string | null, revealed: boolean, limit: number) {
    const finished = this.finishedOn(day, guildId);
    const order = revealed
      ? [desc(WON), desc(STARS), asc(a.playerMoves), asc(a.timeMs), asc(a.endedAt), asc(a.userId)]
      : [asc(a.endedAt), asc(a.userId)];
    const rows = this.db
      .select()
      .from(a)
      .where(finished)
      .orderBy(...order)
      .limit(limit)
      .all();
    const users = this.users.getMany(rows.map((r) => r.userId));
    const entries = rows.flatMap((r, i) => {
      const user = users.get(r.userId);
      return user ? [this.entry(r, user, i + 1, revealed)] : [];
    });
    return { entries, finished };
  }

  private entry(row: AttemptRow, user: PublicUser, rank: number, revealed: boolean): DailyLeaderboardEntry {
    const status = row.status === 'won' ? 'won' : 'failed';
    const result: DailyEntryResult | null =
      revealed && row.ending
        ? {
            ending: row.ending,
            playerMoves: row.playerMoves,
            timeMs: row.timeMs,
            stars: questStars(row.status, row.playerMoves, row.safetyNetUsed),
            quality: decodeQuality(row.quality),
            gameId: row.gameId,
          }
        : null;
    return { rank: revealed ? rank : null, user, status, result };
  }

  /** People in scope still playing `day`, earliest start first. */
  private playing(day: number, guildId: string | null): PublicUser[] {
    const rows = this.db
      .select({ userId: a.userId })
      .from(a)
      .where(and(eq(a.day, day), eq(a.status, 'playing'), this.inGuild(guildId)))
      .orderBy(asc(a.startedAt), asc(a.userId))
      .limit(this.size)
      .all();
    const users = this.users.getMany(rows.map((r) => r.userId));
    return rows.flatMap((r) => users.get(r.userId) ?? []);
  }

  /** 1 + how many finished attempts in scope rank ahead of `row` (same order as the board). */
  private rankOf(row: AttemptRow, finished: SQL | undefined): number {
    const won = row.status === 'won' ? 1 : 0;
    const stars = questStars(row.status, row.playerMoves, row.safetyNetUsed);
    const endedAt = row.endedAt ?? 0;
    const tied = and(eq(WON, won), eq(STARS, stars));
    const ahead = or(
      gt(WON, won),
      and(eq(WON, won), gt(STARS, stars)),
      and(tied, lt(a.playerMoves, row.playerMoves)),
      and(tied, eq(a.playerMoves, row.playerMoves), lt(a.timeMs, row.timeMs)),
      and(tied, eq(a.playerMoves, row.playerMoves), eq(a.timeMs, row.timeMs), lt(a.endedAt, endedAt)),
      and(tied, eq(a.playerMoves, row.playerMoves), eq(a.timeMs, row.timeMs), eq(a.endedAt, endedAt), lt(a.userId, row.userId)),
    );
    const [result] = this.db.select({ n: count() }).from(a).where(and(finished, ahead)).all();
    return (result?.n ?? 0) + 1;
  }

  /** Days in a row, back from today, on which a member of the server won. Today not won yet doesn't break it. */
  serverStreak(guildId: string): DailyServerStreak {
    const today = dayNumberAt(this.now());
    const rows = this.db
      .selectDistinct({ day: a.day })
      .from(a)
      .where(and(eq(a.status, 'won'), lte(a.day, today), this.inGuild(guildId)))
      .all();
    const run = serverRunOf(new Set(rows.map((r) => r.day)), today);
    return { days: run.days, since: run.days > 0 ? dateOf(run.first) : null, wonToday: run.wonToday };
  }

  /**
   * Stars per player over a week (Monday to Sunday UTC, `weeksAgo` back) or all time. Today's
   * results count only once the viewer finished today, so the board can't spoil it.
   */
  starBoard(viewer: PublicUser, scope: 'guild' | 'global', period: 'week' | 'all', weeksAgo = 0): DailyStarBoard {
    const now = this.now();
    const today = dayNumberAt(now);
    this.noteGuilds(viewer.id, now);
    const guildId = this.scopeGuild(viewer, scope);
    const monday = today - weekdayOf(today) - 7 * weeksAgo;
    const [first, last] = period === 'week' ? [monday, monday + 6] : [1, today];
    const lastCounted = this.revealedTo(viewer.id, today) ? last : Math.min(last, today - 1);
    const rows = this.db
      .select({
        userId: a.userId,
        stars: sql<number>`sum(${STARS})`.mapWith(Number),
        cleared: sql<number>`sum(${WON})`.mapWith(Number),
        played: count(),
        winMoves: sql<number>`sum(case when ${a.status} = 'won' then ${a.playerMoves} else 0 end)`.mapWith(Number),
      })
      .from(a)
      .where(and(ne(a.status, 'playing'), gte(a.day, first), lte(a.day, lastCounted), this.inGuild(guildId)))
      .groupBy(a.userId)
      .all();
    rows.sort(
      (x, y) =>
        y.stars - x.stars || y.cleared - x.cleared || x.winMoves - y.winMoves || (x.userId < y.userId ? -1 : x.userId > y.userId ? 1 : 0),
    );
    const top = rows.slice(0, this.size);
    const myIndex = rows.findIndex((r) => r.userId === viewer.id);
    const shown = myIndex >= this.size ? [...top, rows[myIndex]!] : top;
    const users = this.users.getMany(shown.map((r) => r.userId));
    const streaks = this.streaksOf(
      shown.map((r) => r.userId),
      today,
    );
    const entryOf = (r: (typeof rows)[number], rank: number): DailyStarEntry | null => {
      const user = users.get(r.userId);
      return user ? { rank, user, stars: r.stars, cleared: r.cleared, played: r.played, streak: streaks.get(r.userId) ?? 0 } : null;
    };
    const entries = top.flatMap((r, i) => entryOf(r, i + 1) ?? []);
    return {
      scope,
      period,
      from: period === 'week' ? dateOf(first) : null,
      to: period === 'week' ? dateOf(last) : null,
      entries,
      me: myIndex >= 0 ? entryOf(rows[myIndex]!, myIndex + 1) : null,
      serverStreak: guildId ? this.serverStreak(guildId) : null,
    };
  }

  private streaksOf(userIds: string[], today: number): Map<string, number> {
    if (userIds.length === 0) return new Map();
    const rows = this.db.select({ userId: a.userId, day: a.day, status: a.status }).from(a).where(inArray(a.userId, userIds)).all();
    const byUser = Map.groupBy(rows, (r) => r.userId);
    return new Map(userIds.map((id) => [id, streakOf(byUser.get(id) ?? [], today)]));
  }

  /** Your quests, newest first, `days` back from today (missed days included), plus lifetime stats. */
  history(viewer: PublicUser, days = 42): DailyHistory {
    const today = dayNumberAt(this.now());
    const rows = this.db.select().from(a).where(eq(a.userId, viewer.id)).all();
    const byDay = new Map(rows.map((r) => [r.day, r]));
    const finished = rows.filter((r) => r.status !== 'playing');
    const list: DailyHistoryDay[] = [];
    for (let day = today; day >= Math.max(1, today - days + 1); day--) {
      const r = byDay.get(day);
      const done = r && r.status !== 'playing';
      list.push({
        number: day,
        date: dateOf(day),
        state: r ? r.status : day === today ? 'today' : 'missed',
        stars: done ? questStars(r.status, r.playerMoves, r.safetyNetUsed) : null,
        ending: r?.ending ?? null,
        playerMoves: done ? r.playerMoves : null,
        gameId: r?.gameId ?? null,
      });
    }
    return {
      stats: {
        quests: finished.length,
        stars: finished.reduce((sum, r) => sum + questStars(r.status, r.playerMoves, r.safetyNetUsed), 0),
        streak: streakOf(rows, today),
        bestStreak: bestStreakOf(rows),
      },
      days: list,
    };
  }

  /**
   * What the channel recap of `number` shows for a community (a server, a DM's channel) or everyone:
   * finished players best first, then those still playing with a tile per move so far. Only for
   * viewers it is revealed to.
   */
  recapData(number: number, guildId: string | null, scope: RecapData['scope'] = guildId ? 'server' : 'everyone'): RecapData {
    const { entries } = this.dayEntries(number, guildId, true, RECAP_ROWS);
    const finished: RecapData['rows'] = entries.map((e) => ({
      rank: e.rank,
      name: e.user.name,
      status: e.status,
      stars: e.result?.stars ?? 0,
      playerMoves: e.result?.playerMoves ?? 0,
      quality: e.result?.quality ?? null,
    }));
    const playingRows = this.db
      .select({ userId: a.userId, playerMoves: a.playerMoves })
      .from(a)
      .where(and(eq(a.day, number), eq(a.status, 'playing'), this.inGuild(guildId)))
      .orderBy(asc(a.startedAt), asc(a.userId))
      .limit(Math.max(0, RECAP_ROWS - finished.length))
      .all();
    const users = this.users.getMany(playingRows.map((r) => r.userId));
    const playing: RecapData['rows'] = playingRows.flatMap((r) => {
      const user = users.get(r.userId);
      return user
        ? [{ rank: null, name: user.name, status: 'playing' as const, stars: 0 as const, playerMoves: r.playerMoves, quality: null }]
        : [];
    });
    const rows = [...finished, ...playing];
    const [total] = this.db
      .select({ n: count() })
      .from(a)
      .where(and(eq(a.day, number), this.inGuild(guildId)))
      .all();
    return {
      number,
      scope,
      rows,
      serverStreak: guildId ? this.serverStreak(guildId) : null,
      more: Math.max(0, (total?.n ?? 0) - rows.length),
    };
  }

  /** Everyone in the server who played `day`: finished best first, then those still playing. */
  dayPlayers(day: number, guildId: string): DailyDayPlayer[] {
    const rows = this.db
      .select({ userId: a.userId, status: a.status, playerMoves: a.playerMoves, safetyNetUsed: a.safetyNetUsed })
      .from(a)
      .where(and(eq(a.day, day), this.inGuild(guildId)))
      .orderBy(
        asc(sql`(${a.status} = 'playing')`),
        desc(WON),
        desc(STARS),
        asc(a.playerMoves),
        asc(a.timeMs),
        asc(a.startedAt),
        asc(a.userId),
      )
      .all();
    const users = this.users.getMany(rows.map((r) => r.userId));
    return rows.flatMap((r) => {
      const user = users.get(r.userId);
      return user ? [{ user, status: r.status, stars: questStars(r.status, r.playerMoves, r.safetyNetUsed) }] : [];
    });
  }
}

export interface DailyDayPlayer {
  user: PublicUser;
  status: DailyStatus;
  stars: QuestStars;
}
