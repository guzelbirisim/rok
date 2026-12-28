import { aiLevel, moveToUci, type Outcome, otherSide, positionOutcome, replayMoves, uciToMove } from '@rok/rules';
import {
  DAILY_MAX_MOVES,
  type DailyAttemptView,
  type DailyEnding,
  type DailyMoveResult,
  type DailyQuestView,
  type DailyRecapMomentInput,
  type DailyRunInput,
  type DailyStatus,
  type DailyToday,
  DEFAULT_LOCALE,
  type GameResult,
  type Locale,
  type PlayerInfo,
  type PublicUser,
  type Termination,
} from '@rok/shared';
import type { Chess } from 'chess.js';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type ChessEngine, EngineBusyError } from '../../engine/engine';
import { UserError } from '../../i18n';
import { type DiscordApi, shareMomentUrl } from '../../platform/discord';
import type { EventBus } from '../../platform/events';
import type { RoomService } from '../../platform/rooms';
import { systemTime, type TimeSource } from '../../sessions/time';
import type { GamesService } from '../games/service';
import type { CommunityPlays } from '../interactions/plays';
import type { UsersService } from '../users/service';
import { DailyBoards, freezeView } from './boards';
import { DailyCards } from './cards';
import { DailyQualityTagger, decodeQuality } from './quality';
import { recapKey, recapPng, signRecap, verifyRecap } from './recap';
import { DailyReminders } from './reminders';
import { type DailyChallenge, type DailyPosition, DailySchedule, dayNumberAt, dayStartMs, loadDailySeed, utcDate } from './schedule';
import { dailyAttempts, dailyPractice, type RunRow, runTable } from './schema';
import { type StreakInfo, streakInfo } from './scoring';

declare module '../../platform/events' {
  interface AppEvents {
    /** A Daily quest attempt that counts ended (won or failed); practice runs don't. */
    'daily.ended': { userId: string; day: number; status: DailyStatus };
  }
}

/** One recap share per user per this long. */
export const RECAP_COOLDOWN_MS = 10_000;
/** A recap picture is drawn at most once per this long (the route's browser cache is as long). */
export const RECAP_RENDER_MS = 60_000;
/** Recap pictures kept at once: a day has one per community and language that asks. */
const RECAP_RENDERS_KEPT = 64;

/** A player's Daily quest today, as Discord's /status and /share tell it. */
export interface DailyQuestStatus {
  number: number;
  /** Their attempt today; null when they haven't started it (or never signed in to Rok). */
  attempt: { status: DailyStatus; stars: number; playerMoves: number } | null;
  streak: number;
  /** Today's players in the chat it was asked from (a server, else a DM or group DM), and how many cleared it. */
  community: { played: number; cleared: number };
}

export interface DailyServiceDeps {
  db: Db;
  games: GamesService;
  users: UsersService;
  rooms: RoomService;
  engine: ChessEngine;
  /** Uploads recap pictures for Discord's share dialog and sends the Daily quest's launch follow-ups. */
  discord: DiscordApi;
  events: EventBus;
  /** What communities play, for the daily report (`DailyCards`). */
  plays: CommunityPlays;
  /** Whether Discord sends button presses back to Rok (DISCORD_PUBLIC_KEY is set); reminders carry a link otherwise. */
  buttons?: boolean;
  /** Where the website is, for that link. */
  siteUrl?: string;
  /** Server secret; recap image URLs are signed with a key derived from it. */
  secret: string;
  /** Clock (ms); injectable for tests. Defaults to `time.now`. */
  now?: () => number;
  /** Timers for the channel posts (default: real time). */
  time?: TimeSource;
  /** Positions to draw from (default: the bundled seed, loaded on first use). */
  positions?: readonly DailyPosition[];
  /** Rows on a leaderboard (default 50); the viewer's own rank is always included. */
  leaderboardSize?: number;
  /** Wait before a busy engine is asked again for move quality (default 5 s). */
  qualityRetryMs?: number;
}

interface Ended {
  status: Exclude<DailyStatus, 'playing'>;
  ending: DailyEnding;
  termination: Termination;
}

/** The computer's side of a turn: its reply (if it moved) and, if the game ended, how. */
interface TurnOutcome {
  reply: { uci: string; ms: number } | null;
  ended: Ended | null;
}

/** Everything that changes on a run in one request. */
interface RunChange {
  added: { uci: string; ms: number }[];
  ended: Ended | null;
  playerMoves: number;
  timeMs: number;
}

const drawEnding = (o: Outcome): Ended => ({ status: 'failed', ending: 'draw', termination: o.termination });

/**
 * The daily quest: each UTC day everyone gets the same winning position and plays it out against
 * the server's engine until mate, a draw or the move limit. The first run counts, for the day it
 * started; after it the quest can be played again as practice, which counts for nothing. Finished runs
 * get their move quality and stars worked out in the background (`quality`); the boards, streaks and
 * history live in `boards`.
 */
export class DailyService {
  readonly boards: DailyBoards;
  readonly quality: DailyQualityTagger;
  /** The play messages and daily reports, sent as follow-ups of Discord launches. */
  readonly cards: DailyCards;
  /** The opt-in Discord messages before a streak ends. */
  readonly reminders: DailyReminders;
  private readonly db: Db;
  private readonly games: GamesService;
  private readonly rooms: RoomService;
  private readonly engine: ChessEngine;
  private readonly discord: DiscordApi;
  private readonly events: EventBus;
  private readonly recapKey: Buffer;
  private readonly now: () => number;
  private readonly positions: readonly DailyPosition[] | undefined;
  private scheduleCache: DailySchedule | null = null;
  /** Per-user tail of the move/start/resign chain, so one user's requests run one at a time. */
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly lastRecapAt = new Map<string, number>();
  /** Recent recap pictures by day, scope and language; a signed URL can be hit as often as anyone likes. */
  private readonly recapRenders = new Map<string, { at: number; png: Promise<Buffer> }>();

  constructor(deps: DailyServiceDeps) {
    this.db = deps.db;
    this.games = deps.games;
    this.rooms = deps.rooms;
    this.engine = deps.engine;
    this.discord = deps.discord;
    this.events = deps.events;
    this.recapKey = recapKey(deps.secret);
    const time = deps.time ?? systemTime;
    this.now = deps.now ?? time.now;
    this.positions = deps.positions;
    this.boards = new DailyBoards({ db: deps.db, users: deps.users, rooms: deps.rooms, now: this.now, size: deps.leaderboardSize ?? 50 });
    this.quality = new DailyQualityTagger({
      db: deps.db,
      engine: deps.engine,
      games: deps.games,
      retryMs: deps.qualityRetryMs,
      onTagged: () => this.boards.changed(),
    });
    this.cards = new DailyCards({
      db: deps.db,
      boards: this.boards,
      rooms: deps.rooms,
      discord: deps.discord,
      plays: deps.plays,
      time: { ...time, now: this.now },
    });
    this.reminders = new DailyReminders({
      db: deps.db,
      discord: deps.discord,
      time: { ...time, now: this.now },
      streakOf: (userId) => this.streakInfo(userId),
      questUrl: deps.buttons ? null : `${deps.siteUrl ?? ''}/daily`,
    });
    // Restart recovery: attempts that finished before the check ran get it now.
    this.quality.resume();
  }

  /** Stops the timers behind Discord posts and reminders. */
  stop(): void {
    this.cards.stop();
    this.reminders.stop();
  }

  private get schedule(): DailySchedule {
    this.scheduleCache ??= new DailySchedule(this.positions ?? loadDailySeed());
    return this.scheduleCache;
  }

  challengeOf(day: number): DailyChallenge {
    return this.schedule.forDay(day);
  }

  /**
   * The position and computer level everyone faces on `day`: the ones its first attempt got, so a new
   * puzzle list or a retune of the weekly ramp never changes a quest someone played; the schedule's
   * before anyone started.
   */
  private questOf(day: number): Pick<RunRow, 'positionId' | 'initialFen' | 'color' | 'level'> {
    const { positionId, initialFen, color, level } = dailyAttempts;
    const first = this.db
      .select({ positionId, initialFen, color, level })
      .from(dailyAttempts)
      .where(eq(dailyAttempts.day, day))
      .orderBy(asc(dailyAttempts.startedAt))
      .limit(1)
      .get();
    if (first) return first;
    const { position, level: planned } = this.challengeOf(day);
    return { positionId: position.id, initialFen: position.fen, color: position.color, level: planned };
  }

  today(user: PublicUser | null): DailyToday {
    const now = this.now();
    const day = dayNumberAt(now);
    const quest = this.questOf(day);
    const mine = user ? this.attemptsOf(user.id) : [];
    if (user) this.boards.noteGuilds(user.id, now);
    const todays = mine.find((a) => a.day === day);
    const practice = user ? this.latest(user.id, { number: day, practice: true }) : undefined;
    const unfinished = mine.find((a) => a.day < day && a.status === 'playing');
    const streak = streakInfo(mine, day);
    return {
      number: day,
      date: utcDate(dayStartMs(day)),
      fen: quest.initialFen,
      color: quest.color,
      level: aiLevel(quest.level).level,
      myAttempt: todays ? this.view(todays, false) : null,
      unfinished: unfinished ? this.view(unfinished, false) : null,
      practice: practice?.status === 'playing' ? this.view(practice, true) : null,
      streak: streak.days,
      freeze: freezeView(streak),
      nextInMs: dayStartMs(day + 1) - now,
      questsPlayed: mine.length,
    };
  }

  start(user: PublicUser): Promise<DailyAttemptView> {
    return this.serialized(user.id, () => {
      const now = this.now();
      const day = dayNumberAt(now);
      this.boards.noteGuilds(user.id, now);
      const todays = this.latest(user.id, { number: day, practice: false });
      if (todays?.status === 'playing') return this.view(todays, false);
      if (todays) throw new UserError('CONFLICT', /*i18n*/ 'You already played today. Come back tomorrow!');
      const row = this.freshRun(user.id, day, now);
      this.db.insert(dailyAttempts).values(row).run();
      this.boards.changed();
      this.cards.announce(user.id, day);
      return this.view(row, false);
    });
  }

  /**
   * Starts a practice run of quest #`number` against the computer everyone faced that day: today's once
   * the run that counts is over, a past day's any time. A past run still in progress counts, so it goes first.
   */
  practice(user: PublicUser, number: number): Promise<DailyAttemptView> {
    return this.serialized(user.id, () => {
      const now = this.now();
      this.requireOut(number);
      const first = this.latest(user.id, { number, practice: false });
      if (first ? first.status === 'playing' : number === dayNumberAt(now))
        throw new UserError('CONFLICT', /*i18n*/ 'Finish quest #{number} first', { number });
      const last = this.latest(user.id, { number, practice: true });
      if (last?.status === 'playing') return this.view(last, true);
      // `startedAt` is part of the key.
      const row = this.freshRun(user.id, number, Math.max(now, (last?.startedAt ?? 0) + 1));
      this.db.insert(dailyPractice).values(row).run();
      return this.view(row, true);
    });
  }

  /** One day's quest and the caller's runs of it. */
  quest(user: PublicUser, number: number): DailyQuestView {
    this.requireOut(number);
    const quest = this.questOf(number);
    const first = this.latest(user.id, { number, practice: false });
    const practice = this.latest(user.id, { number, practice: true });
    return {
      number,
      date: utcDate(dayStartMs(number)),
      fen: quest.initialFen,
      color: quest.color,
      level: quest.level,
      first: first ? this.view(first, false) : null,
      practice: practice ? this.view(practice, true) : null,
    };
  }

  private requireOut(number: number): void {
    if (number > dayNumberAt(this.now())) throw new UserError('NOT_FOUND', /*i18n*/ "Quest #{number} isn't out yet", { number });
  }

  /** A run of `day`'s quest from its start position. */
  private freshRun(userId: string, day: number, startedAt: number): RunRow {
    return newRun({ userId, day, ...this.questOf(day) }, startedAt);
  }

  /** The caller's run as it stands. */
  run(user: PublicUser, run: DailyRunInput): DailyAttemptView {
    const row = this.latest(user.id, run);
    if (!row) throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Start quest #{number} first', { number: run.number });
    return this.view(row, run.practice);
  }

  /** Plays a move in `run` (the one the client is showing), `ply` moves into it. */
  move(user: PublicUser, run: DailyRunInput, uci: string, ply: number): Promise<DailyMoveResult> {
    return this.serialized(user.id, async () => {
      const row = this.requirePlaying(user.id, run);
      const moves = splitMoves(row.moves);
      if (ply !== moves.length) throw new UserError('CONFLICT', /*i18n*/ 'The board changed. Refresh and try again.');
      const { chess } = replayMoves(row.initialFen, moves);
      let played: string;
      try {
        played = moveToUci(chess.move(uciToMove(uci)));
      } catch {
        throw new UserError('BAD_REQUEST', /*i18n*/ "That move isn't allowed");
      }
      const thinkMs = Math.max(0, this.now() - row.turnStartedAt);
      const playerMoves = row.playerMoves + 1;
      const { reply, ended } = await this.computerTurn(row, chess, [...moves, played], playerMoves);
      const added = [{ uci: played, ms: thinkMs }, ...(reply ? [reply] : [])];
      const saved = this.save(user, run.practice, row, { added, ended, playerMoves, timeMs: row.timeMs + thinkMs });
      return { ...this.view(saved, run.practice), reply: reply?.uci ?? null, streak: this.streakInfo(user.id).days };
    });
  }

  resign(user: PublicUser, run: DailyRunInput): Promise<DailyAttemptView> {
    return this.serialized(user.id, () => {
      const row = this.requirePlaying(user.id, run);
      const ended: Ended = { status: 'failed', ending: 'resigned', termination: 'resign' };
      const saved = this.save(user, run.practice, row, { added: [], ended, playerMoves: row.playerMoves, timeMs: row.timeMs });
      return this.view(saved, run.practice);
    });
  }

  /**
   * A signed URL of the recap image of day `number` for the viewer's server ('guild') or everyone.
   * Only for viewers who may see that day's results, so a link never reveals more than its signer saw.
   */
  recapUrl(viewer: PublicUser, number: number, scope: 'guild' | 'global', locale: Locale = DEFAULT_LOCALE): { url: string } {
    const guildId = this.rooms.scopeGuild(viewer.id, scope);
    this.requireRevealed(viewer, number);
    const g = guildId ?? 'global';
    // The language isn't signed: it only changes the words, never what the picture reveals.
    const query = new URLSearchParams({ lang: locale, g, sig: signRecap(this.recapKey, number, g) });
    return { url: `/api/daily/${number}/recap.png?${query}` };
  }

  /** The recap PNG for a signed URL; null when the signature doesn't match. Drawn at most once a minute. */
  async recapImage(number: number, g: string, sig: string, locale: Locale = DEFAULT_LOCALE): Promise<Buffer | null> {
    if (!verifyRecap(this.recapKey, number, g, sig)) return null;
    const key = `${number} ${g} ${locale}`;
    const now = this.now();
    const kept = this.recapRenders.get(key);
    if (kept && now - kept.at < RECAP_RENDER_MS) return kept.png;
    const png = recapPng(this.boards.recapData(number, g === 'global' ? null : g), locale);
    this.recapRenders.delete(key);
    this.recapRenders.set(key, { at: now, png });
    // A failed drawing isn't kept.
    png.catch(() => {
      if (this.recapRenders.get(key)?.png === png) this.recapRenders.delete(key);
    });
    for (const old of this.recapRenders.keys()) {
      if (this.recapRenders.size <= RECAP_RENDERS_KEPT) break;
      this.recapRenders.delete(old);
    }
    return png;
  }

  /**
   * The recap of day `number` (same scope as `recapUrl`) uploaded for Discord's share dialog, where
   * the player picks the chats to post it in. Returns its Discord CDN URL.
   */
  async recapMoment(
    viewer: PublicUser,
    { number, scope, accessToken }: DailyRecapMomentInput,
    locale: Locale = DEFAULT_LOCALE,
  ): Promise<{ mediaUrl: string }> {
    const guildId = this.rooms.scopeGuild(viewer.id, scope);
    this.requireRevealed(viewer, number);
    this.takeRecapSlot(viewer.id);
    const png = await recapPng(this.boards.recapData(number, guildId), locale);
    return { mediaUrl: await shareMomentUrl(this.discord, accessToken, png, `rok-quest-${number}.png`) };
  }

  private requireRevealed(viewer: PublicUser, number: number): void {
    if (number > dayNumberAt(this.now()) || !this.boards.revealedTo(viewer.id, number)) {
      throw new UserError('FORBIDDEN', /*i18n*/ 'Finish the quest first to see how everyone did.');
    }
  }

  private takeRecapSlot(userId: string): void {
    const now = this.now();
    for (const [id, at] of this.lastRecapAt) if (now - at >= RECAP_COOLDOWN_MS) this.lastRecapAt.delete(id);
    if (this.lastRecapAt.has(userId)) {
      throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'You just shared a recap. Try again in a few seconds.');
    }
    this.lastRecapAt.set(userId, now);
  }

  /**
   * The computer's turn after the player's move, unless that move ended the game: it plays on until
   * mate, however lost it is. `chess` is the position after the player's move and advances with the reply.
   */
  private async computerTurn(row: RunRow, chess: Chess, moves: string[], playerMoves: number): Promise<TurnOutcome> {
    const outcome = positionOutcome(chess);
    if (outcome?.termination === 'checkmate')
      return { reply: null, ended: { status: 'won', ending: 'checkmate', termination: 'checkmate' } };
    if (outcome) return { reply: null, ended: drawEnding(outcome) };
    if (playerMoves >= DAILY_MAX_MOVES)
      return { reply: null, ended: { status: 'failed', ending: 'move-limit', termination: 'move-limit' } };

    const started = this.now();
    const uci = await this.think(() => this.engine.chooseMove(row.initialFen, row.level, { moves, owner: `daily:${row.userId}` }));
    if (!uci) throw new UserError('INTERNAL_SERVER_ERROR', /*i18n*/ "The computer couldn't find a move. Try again.");
    chess.move(uciToMove(uci));
    const reply = { uci, ms: this.now() - started };
    const after = positionOutcome(chess);
    if (after?.termination === 'checkmate') return { reply, ended: { status: 'failed', ending: 'checkmated', termination: 'checkmate' } };
    return { reply, ended: after ? drawEnding(after) : null };
  }

  /** Runs an engine call; a failure leaves the attempt untouched so the player can resend the move. */
  private async think<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err) {
      if (err instanceof EngineBusyError)
        throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'The computer is busy right now. Try again in a moment.');
      throw new UserError('INTERNAL_SERVER_ERROR', /*i18n*/ 'The computer got stuck. Try that move again.', undefined, { cause: err });
    }
  }

  /** Writes the change; a finished run is also stored as a game and queued for its move quality. */
  private save(user: PublicUser, practice: boolean, before: RunRow, change: RunChange): RunRow {
    const now = this.now();
    const { ended } = change;
    const row: RunRow = {
      ...before,
      moves: [...splitMoves(before.moves), ...change.added.map((m) => m.uci)].join(' '),
      moveTimes: [...before.moveTimes, ...change.added.map((m) => m.ms)],
      playerMoves: change.playerMoves,
      timeMs: change.timeMs,
      turnStartedAt: now,
      // A win's stars come with its move quality.
      ...(ended && { ...ended, endedAt: now, stars: ended.status === 'won' ? null : 0 }),
    };
    const table = runTable(practice);
    this.db.transaction(() => {
      if (ended) row.gameId = this.recordGame(user, practice, row, ended).id;
      this.db
        .update(table)
        .set(row)
        .where(and(eq(table.userId, row.userId), eq(table.day, row.day), eq(table.startedAt, row.startedAt)))
        .run();
    });
    if (!practice) this.boards.changed();
    if (ended) {
      this.quality.add({ userId: row.userId, day: row.day, startedAt: row.startedAt, practice });
      if (!practice) this.events.emit('daily.ended', { userId: row.userId, day: row.day, status: ended.status });
    }
    return row;
  }

  private recordGame(user: PublicUser, practice: boolean, row: RunRow, ended: Ended): { id: string } {
    const me: PlayerInfo = { kind: 'user', user };
    const computer: PlayerInfo = { kind: 'ai', level: row.level };
    const winner = ended.status === 'won' ? row.color : otherSide(row.color);
    let result: GameResult | null = winner === 'white' ? '1-0' : '0-1';
    if (ended.ending === 'draw') result = '1/2-1/2';
    if (ended.ending === 'move-limit') result = null;
    return this.games.record({
      mode: 'standard',
      origin: 'daily',
      white: row.color === 'white' ? me : computer,
      black: row.color === 'white' ? computer : me,
      timeControl: null,
      initialFen: row.initialFen,
      moves: splitMoves(row.moves),
      moveTimes: row.moveTimes,
      result,
      termination: ended.termination,
      source: null,
      sessionId: null,
      guildId: null,
      createdAt: row.startedAt,
      endedAt: row.endedAt ?? this.now(),
      ownerId: user.id,
      meta: { quest: { stars: row.stars, ...(practice && { practice }) } },
    });
  }

  /** The run the client is acting on; it must still be in progress (an old tab gets CONFLICT). */
  private requirePlaying(userId: string, run: DailyRunInput): RunRow {
    const { number } = run;
    const row = this.latest(userId, run);
    if (!row) throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Start quest #{number} first', { number });
    if (row.status !== 'playing') throw new UserError('CONFLICT', /*i18n*/ 'Quest #{number} is already over', { number });
    return row;
  }

  /** The run that counts, or the newest practice run. */
  private latest(userId: string, { number, practice }: DailyRunInput): RunRow | undefined {
    const table = runTable(practice);
    return this.db
      .select()
      .from(table)
      .where(and(eq(table.userId, userId), eq(table.day, number)))
      .orderBy(desc(table.startedAt))
      .get();
  }

  private attemptsOf(userId: string): RunRow[] {
    return this.db.select().from(dailyAttempts).where(eq(dailyAttempts.userId, userId)).orderBy(desc(dailyAttempts.day)).all();
  }

  private streakInfo(userId: string): StreakInfo {
    return streakInfo(this.statusesOf(userId), dayNumberAt(this.now()));
  }

  private statusesOf(userId: string) {
    return this.db
      .select({ day: dailyAttempts.day, status: dailyAttempts.status })
      .from(dailyAttempts)
      .where(eq(dailyAttempts.userId, userId))
      .all();
  }

  /** Quests finished and won, and the longest run of days played in a row (achievements). */
  questRecord(userId: string): { finished: number; wins: number; bestStreak: number } {
    const days = this.statusesOf(userId);
    return {
      finished: days.filter((d) => d.status !== 'playing').length,
      wins: days.filter((d) => d.status === 'won').length,
      bestStreak: streakInfo(days, dayNumberAt(this.now())).best,
    };
  }

  /** Reads only: today's attempt and streak of `userId`, and how `communityId` (if any) is doing today. */
  questStatus(userId: string, communityId: string | null): DailyQuestStatus {
    const day = dayNumberAt(this.now());
    const row = this.latest(userId, { number: day, practice: false });
    const players = communityId ? this.boards.dayPlayers(day, communityId) : [];
    return {
      number: day,
      attempt: row ? { status: row.status, stars: row.stars ?? 0, playerMoves: row.playerMoves } : null,
      streak: this.streakInfo(userId).days,
      community: { played: players.length, cleared: players.filter((p) => p.status === 'won').length },
    };
  }

  /**
   * The picture for `userId`'s /share once they finished today's quest: their own result only, so it
   * spoils nobody else's before the daily report. Sharing in a chat makes them one of its players (as
   * a launch there does), so its reports count them.
   */
  shareCard(userId: string, communityId: string, locale: Locale): Promise<Buffer> {
    const now = this.now();
    this.boards.noteMember(communityId, userId, now);
    return recapPng(this.boards.playerCard(userId, dayNumberAt(now)), locale);
  }

  private view(row: RunRow, practice: boolean): DailyAttemptView {
    const moves = splitMoves(row.moves);
    return {
      number: row.day,
      date: utcDate(dayStartMs(row.day)),
      practice,
      status: row.status,
      ending: row.ending,
      termination: row.termination,
      initialFen: row.initialFen,
      fen: replayMoves(row.initialFen, moves).chess.fen(),
      color: row.color,
      level: row.level,
      moves,
      playerMoves: row.playerMoves,
      timeMs: row.timeMs,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      gameId: row.gameId,
      stars: row.stars,
      accuracy: row.accuracy,
      quality: decodeQuality(row.quality),
      botHealth: row.botHealth === null ? null : row.botHealth.split(' ').map(Number),
    };
  }

  private serialized<T>(userId: string, task: () => T | Promise<T>): Promise<T> {
    const previous = this.locks.get(userId) ?? Promise.resolve();
    const run = previous.then(task);
    const tail = run.catch(() => undefined);
    this.locks.set(userId, tail);
    void tail.then(() => {
      if (this.locks.get(userId) === tail) this.locks.delete(userId);
    });
    return run;
  }
}

function splitMoves(moves: string): string[] {
  return moves ? moves.split(' ') : [];
}

/** A fresh run of a day's challenge, from its start position. */
function newRun(
  { userId, day, positionId, initialFen, color, level }: Pick<RunRow, 'userId' | 'day' | 'positionId' | 'initialFen' | 'color' | 'level'>,
  startedAt: number,
): RunRow {
  return {
    userId,
    day,
    positionId,
    initialFen,
    color,
    level,
    moves: '',
    moveTimes: [],
    status: 'playing',
    ending: null,
    termination: null,
    playerMoves: 0,
    timeMs: 0,
    turnStartedAt: startedAt,
    gameId: null,
    startedAt,
    endedAt: null,
    quality: null,
    accuracy: null,
    stars: null,
    botHealth: null,
  };
}
