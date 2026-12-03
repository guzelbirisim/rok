import { aiLevel, moveToUci, type Outcome, otherSide, positionOutcome, replayMoves, uciToMove } from '@chessdc/rules';
import {
  DAILY_MAX_MOVES,
  DAILY_RESIGN_EVAL,
  DAILY_RESIGN_TURNS,
  type DailyAttemptView,
  type DailyEnding,
  type DailyLeaderboard,
  type DailyLeaderboardEntry,
  type DailyMoveResult,
  type DailyRules,
  type DailyStatus,
  type DailyToday,
  type GameResult,
  type PlayerInfo,
  type PublicUser,
  type Termination,
} from '@chessdc/shared';
import { TRPCError } from '@trpc/server';
import type { Chess } from 'chess.js';
import { and, asc, count, desc, eq, gt, inArray, lt, ne, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type ChessEngine, EngineBusyError } from '../../engine/engine';
import type { RoomService } from '../../platform/rooms';
import type { GamesService } from '../games/service';
import type { UsersService } from '../users/service';
import { materialEdgeText } from './material';
import { type DailyChallenge, type DailyPosition, DailySchedule, dayNumberAt, dayStartMs, loadDailySeed, utcDate } from './schedule';
import { dailyAttempts, dailyGuildMembers } from './schema';
import { isLostFor, shareText, streakOf } from './scoring';

/** Depth of the computer's honest look at its own position for the resignation rule, whatever its level. */
const RESIGN_CHECK_DEPTH = 10;
/** 1 for a won attempt, 0 otherwise: the leaderboard's first sort key. */
const WON = sql<number>`(${dailyAttempts.status} = 'won')`;

export const DAILY_RULES: DailyRules = {
  maxMoves: DAILY_MAX_MOVES,
  resignEval: DAILY_RESIGN_EVAL,
  resignTurns: DAILY_RESIGN_TURNS,
  lines: [
    "You're ahead. Win it from here!",
    'Checkmate the computer, or get so far ahead that it gives up.',
    `You have ${DAILY_MAX_MOVES} moves. A draw counts as a loss.`,
    'One try a day. Fewer moves and less time rank higher.',
  ],
};

type AttemptRow = typeof dailyAttempts.$inferSelect;

export interface DailyServiceDeps {
  db: Db;
  games: GamesService;
  users: UsersService;
  rooms: RoomService;
  engine: ChessEngine;
  /** Clock (ms); injectable for tests. */
  now?: () => number;
  /** Positions to draw from (default: the bundled seed, loaded on first use). */
  positions?: readonly DailyPosition[];
  /** Rows on a leaderboard (default 50); the viewer's own rank is always included. */
  leaderboardSize?: number;
}

interface Ended {
  status: Exclude<DailyStatus, 'playing'>;
  ending: DailyEnding;
  termination: Termination;
}

/** The computer's side of a turn: its reply (if it moved) and, if the game ended, how. */
interface TurnOutcome {
  reply: { uci: string; ms: number } | null;
  losingTurns: number;
  ended: Ended | null;
}

/** Everything that changes on an attempt in one request. */
interface AttemptChange {
  added: { uci: string; ms: number }[];
  losingTurns: number;
  ended: Ended | null;
  playerMoves: number;
  timeMs: number;
}

const drawEnding = (o: Outcome): Ended => ({ status: 'failed', ending: 'draw', termination: o.termination });

/**
 * The daily challenge: each UTC day everyone gets the same winning position and plays it out
 * against the server's engine. One attempt per user per day; it counts for the day it started.
 */
export class DailyService {
  private readonly db: Db;
  private readonly games: GamesService;
  private readonly users: UsersService;
  private readonly rooms: RoomService;
  private readonly engine: ChessEngine;
  private readonly now: () => number;
  private readonly positions: readonly DailyPosition[] | undefined;
  private readonly leaderboardSize: number;
  private scheduleCache: DailySchedule | null = null;
  /** Per-user tail of the move/start/resign chain, so one user's requests run one at a time. */
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(deps: DailyServiceDeps) {
    this.db = deps.db;
    this.games = deps.games;
    this.users = deps.users;
    this.rooms = deps.rooms;
    this.engine = deps.engine;
    this.now = deps.now ?? Date.now;
    this.positions = deps.positions;
    this.leaderboardSize = deps.leaderboardSize ?? 50;
  }

  private get schedule(): DailySchedule {
    this.scheduleCache ??= new DailySchedule(this.positions ?? loadDailySeed());
    return this.scheduleCache;
  }

  challengeOf(day: number): DailyChallenge {
    return this.schedule.forDay(day);
  }

  today(user: PublicUser | null): DailyToday {
    const now = this.now();
    const day = dayNumberAt(now);
    const challenge = this.challengeOf(day);
    const level = aiLevel(challenge.level);
    const mine = user ? this.attemptsOf(user.id) : [];
    if (user) this.noteGuilds(user.id, now);
    const todays = mine.find((a) => a.day === day);
    const unfinished = mine.find((a) => a.day < day && a.status === 'playing');
    const streak = user ? streakOf(mine, day) : 0;
    return {
      number: day,
      date: challenge.date,
      fen: challenge.position.fen,
      color: challenge.position.color,
      level: level.level,
      levelName: level.name,
      levelStrength: level.strength,
      materialEdge: materialEdgeText(challenge.position.fen, challenge.position.color),
      rules: DAILY_RULES,
      myAttempt: todays ? this.view(todays, streak) : null,
      unfinished: unfinished ? this.view(unfinished, streak) : null,
      streak,
      nextInMs: dayStartMs(day + 1) - now,
    };
  }

  start(user: PublicUser): Promise<DailyAttemptView> {
    return this.serialized(user.id, () => {
      const now = this.now();
      const day = dayNumberAt(now);
      this.noteGuilds(user.id, now);
      const playing = this.playingAttempt(user.id);
      if (playing && playing.day === day) return this.viewWithStreak(playing);
      if (playing) throw new TRPCError({ code: 'CONFLICT', message: `Finish daily #${playing.day} first` });
      if (this.attempt(user.id, day)) throw new TRPCError({ code: 'CONFLICT', message: 'You already played today. Come back tomorrow!' });
      const challenge = this.challengeOf(day);
      const row: AttemptRow = {
        userId: user.id,
        day,
        positionId: challenge.position.id,
        initialFen: challenge.position.fen,
        color: challenge.position.color,
        level: challenge.level,
        moves: '',
        moveTimes: [],
        status: 'playing',
        ending: null,
        termination: null,
        playerMoves: 0,
        timeMs: 0,
        turnStartedAt: now,
        losingTurns: 0,
        gameId: null,
        startedAt: now,
        endedAt: null,
      };
      this.db.insert(dailyAttempts).values(row).run();
      return this.viewWithStreak(row);
    });
  }

  /** Plays a move in attempt #`number` (the one the client is showing), `ply` moves into it. */
  move(user: PublicUser, number: number, uci: string, ply: number): Promise<DailyMoveResult> {
    return this.serialized(user.id, async () => {
      const attempt = this.requirePlaying(user.id, number);
      const moves = splitMoves(attempt.moves);
      if (ply !== moves.length) throw new TRPCError({ code: 'CONFLICT', message: 'The board changed. Refresh and try again.' });
      const { chess } = replayMoves(attempt.initialFen, moves);
      let played: string;
      try {
        played = moveToUci(chess.move(uciToMove(uci)));
      } catch {
        throw new TRPCError({ code: 'BAD_REQUEST', message: "That move isn't allowed" });
      }
      const thinkMs = Math.max(0, this.now() - attempt.turnStartedAt);
      const playerMoves = attempt.playerMoves + 1;
      const turn = await this.computerTurn(attempt, chess, [...moves, played], playerMoves);
      const added = [{ uci: played, ms: thinkMs }, ...(turn.reply ? [turn.reply] : [])];
      const row = this.save(user, attempt, { ...turn, added, playerMoves, timeMs: attempt.timeMs + thinkMs });
      const streak = this.streak(user.id);
      return { ...this.view(row, streak), reply: turn.reply?.uci ?? null, streak };
    });
  }

  resign(user: PublicUser, number: number): Promise<DailyAttemptView> {
    return this.serialized(user.id, () => {
      const attempt = this.requirePlaying(user.id, number);
      const change: AttemptChange = {
        added: [],
        losingTurns: attempt.losingTurns,
        ended: { status: 'failed', ending: 'resigned', termination: 'resign' },
        playerMoves: attempt.playerMoves,
        timeMs: attempt.timeMs,
      };
      return this.viewWithStreak(this.save(user, attempt, change));
    });
  }

  /**
   * Finished attempts of one day (default today), best first: the top `leaderboardSize` plus the
   * viewer's own rank. 'guild' limits it to people seen playing from the server of the viewer's
   * current (verified) Discord room.
   */
  leaderboard(viewer: PublicUser, scope: 'guild' | 'global', number?: number): DailyLeaderboard {
    const now = this.now();
    const day = number ?? dayNumberAt(now);
    this.noteGuilds(viewer.id, now);
    let inScope: SQL | undefined;
    if (scope === 'guild') {
      const guildId = this.rooms.roomsOfUser(viewer.id).find((r) => r.guildId)?.guildId;
      if (!guildId) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Open chessdc in a Discord server to see its board' });
      const members = this.db
        .select({ userId: dailyGuildMembers.userId })
        .from(dailyGuildMembers)
        .where(eq(dailyGuildMembers.guildId, guildId));
      inScope = inArray(dailyAttempts.userId, members);
    }
    const finished = and(eq(dailyAttempts.day, day), ne(dailyAttempts.status, 'playing'), inScope);
    const top = this.db
      .select()
      .from(dailyAttempts)
      .where(finished)
      .orderBy(desc(WON), asc(dailyAttempts.playerMoves), asc(dailyAttempts.timeMs), asc(dailyAttempts.endedAt), asc(dailyAttempts.userId))
      .limit(this.leaderboardSize)
      .all();
    const mine = this.db
      .select()
      .from(dailyAttempts)
      .where(and(finished, eq(dailyAttempts.userId, viewer.id)))
      .get();
    const users = this.users.getMany([...top.map((r) => r.userId), ...(mine ? [viewer.id] : [])]);
    const entry = (r: AttemptRow, rank: number): DailyLeaderboardEntry | null => {
      const user = users.get(r.userId);
      if (!user || r.status === 'playing' || !r.ending) return null;
      return { rank, user, status: r.status, ending: r.ending, playerMoves: r.playerMoves, timeMs: r.timeMs, gameId: r.gameId };
    };
    const entries = top.flatMap((r, i) => entry(r, i + 1) ?? []);
    const myTop = entries.find((e) => e.user.id === viewer.id);
    return {
      number: day,
      date: utcDate(dayStartMs(day)),
      scope,
      entries,
      me: myTop ?? (mine ? entry(mine, this.rankOf(mine, finished)) : null),
    };
  }

  /** 1 + how many finished attempts in scope rank ahead of `row` (same order as the board). */
  private rankOf(row: AttemptRow, finished: SQL | undefined): number {
    const a = dailyAttempts;
    const won = row.status === 'won' ? 1 : 0;
    const endedAt = row.endedAt ?? 0;
    const ahead = or(
      gt(WON, won),
      and(eq(WON, won), lt(a.playerMoves, row.playerMoves)),
      and(eq(WON, won), eq(a.playerMoves, row.playerMoves), lt(a.timeMs, row.timeMs)),
      and(eq(WON, won), eq(a.playerMoves, row.playerMoves), eq(a.timeMs, row.timeMs), lt(a.endedAt, endedAt)),
      and(eq(WON, won), eq(a.playerMoves, row.playerMoves), eq(a.timeMs, row.timeMs), eq(a.endedAt, endedAt), lt(a.userId, row.userId)),
    );
    const [result] = this.db.select({ n: count() }).from(a).where(and(finished, ahead)).all();
    return (result?.n ?? 0) + 1;
  }

  /**
   * The computer's turn after the player's move, unless that move ended the game. `chess` is the
   * position after the player's move and advances with the reply.
   */
  private async computerTurn(attempt: AttemptRow, chess: Chess, moves: string[], playerMoves: number): Promise<TurnOutcome> {
    const outcome = positionOutcome(chess);
    const { losingTurns: before } = attempt;
    if (outcome?.termination === 'checkmate')
      return { reply: null, losingTurns: before, ended: { status: 'won', ending: 'checkmate', termination: 'checkmate' } };
    if (outcome) return { reply: null, losingTurns: before, ended: drawEnding(outcome) };

    const started = this.now();
    const judged = await this.think(() =>
      this.engine.search(
        { fen: attempt.initialFen, moves, depth: RESIGN_CHECK_DEPTH, multipv: 1, skill: 20 },
        { owner: `daily:${attempt.userId}` },
      ),
    );
    const losingTurns = isLostFor(judged.lines[0]?.score) ? before + 1 : 0;
    if (losingTurns >= DAILY_RESIGN_TURNS)
      return { reply: null, losingTurns, ended: { status: 'won', ending: 'computer-resigned', termination: 'resign' } };
    if (playerMoves >= DAILY_MAX_MOVES)
      return { reply: null, losingTurns, ended: { status: 'failed', ending: 'move-limit', termination: 'move-limit' } };

    const uci = await this.think(() =>
      this.engine.chooseMove(attempt.initialFen, attempt.level, { moves, owner: `daily:${attempt.userId}` }),
    );
    if (!uci) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: "The computer couldn't find a move. Try again." });
    chess.move(uciToMove(uci));
    const reply = { uci, ms: this.now() - started };
    const after = positionOutcome(chess);
    if (after?.termination === 'checkmate')
      return { reply, losingTurns, ended: { status: 'failed', ending: 'checkmated', termination: 'checkmate' } };
    return { reply, losingTurns, ended: after ? drawEnding(after) : null };
  }

  /** Runs an engine call; a failure leaves the attempt untouched so the player can resend the move. */
  private async think<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err) {
      if (err instanceof EngineBusyError) throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: err.message, cause: err });
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'The computer got stuck. Try that move again.', cause: err });
    }
  }

  /** Writes the change; a finished attempt is also stored as a game for replay and review. */
  private save(user: PublicUser, attempt: AttemptRow, change: AttemptChange): AttemptRow {
    const now = this.now();
    const row: AttemptRow = {
      ...attempt,
      moves: [...splitMoves(attempt.moves), ...change.added.map((m) => m.uci)].join(' '),
      moveTimes: [...attempt.moveTimes, ...change.added.map((m) => m.ms)],
      playerMoves: change.playerMoves,
      timeMs: change.timeMs,
      turnStartedAt: now,
      losingTurns: change.losingTurns,
    };
    const { ended } = change;
    if (ended) Object.assign(row, { status: ended.status, ending: ended.ending, termination: ended.termination, endedAt: now });
    const update = () => {
      if (ended) row.gameId = this.recordGame(user, row, ended).id;
      const { userId, day, ...changes } = row;
      this.db
        .update(dailyAttempts)
        .set(changes)
        .where(and(eq(dailyAttempts.userId, userId), eq(dailyAttempts.day, day)))
        .run();
    };
    this.db.transaction(update);
    return row;
  }

  private recordGame(user: PublicUser, row: AttemptRow, ended: Ended): { id: string } {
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
    });
  }

  /** The attempt the client is acting on; it must still be in progress (an old tab gets CONFLICT). */
  private requirePlaying(userId: string, number: number): AttemptRow {
    const attempt = this.attempt(userId, number);
    if (!attempt) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: `Start daily #${number} first` });
    if (attempt.status !== 'playing') throw new TRPCError({ code: 'CONFLICT', message: `Daily #${number} is already over` });
    return attempt;
  }

  private attempt(userId: string, day: number): AttemptRow | undefined {
    return this.db
      .select()
      .from(dailyAttempts)
      .where(and(eq(dailyAttempts.userId, userId), eq(dailyAttempts.day, day)))
      .get();
  }

  private playingAttempt(userId: string): AttemptRow | undefined {
    return this.db
      .select()
      .from(dailyAttempts)
      .where(and(eq(dailyAttempts.userId, userId), eq(dailyAttempts.status, 'playing')))
      .orderBy(desc(dailyAttempts.day))
      .get();
  }

  private attemptsOf(userId: string): AttemptRow[] {
    return this.db.select().from(dailyAttempts).where(eq(dailyAttempts.userId, userId)).orderBy(desc(dailyAttempts.day)).all();
  }

  private streak(userId: string): number {
    const days = this.db
      .select({ day: dailyAttempts.day, status: dailyAttempts.status })
      .from(dailyAttempts)
      .where(eq(dailyAttempts.userId, userId))
      .all();
    return streakOf(days, dayNumberAt(this.now()));
  }

  private viewWithStreak(row: AttemptRow): DailyAttemptView {
    return this.view(row, this.streak(row.userId));
  }

  private view(row: AttemptRow, streak: number): DailyAttemptView {
    const moves = splitMoves(row.moves);
    const ended = row.status !== 'playing' && row.ending;
    return {
      number: row.day,
      date: utcDate(dayStartMs(row.day)),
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
      computerLosingTurns: row.losingTurns,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      gameId: row.gameId,
      shareText: ended
        ? shareText({ number: row.day, status: row.status, ending: ended, playerMoves: row.playerMoves, timeMs: row.timeMs }, streak)
        : null,
    };
  }

  /** Remembers which Discord servers the user is playing from (verified rooms only). */
  private noteGuilds(userId: string, now: number): void {
    const guildIds = new Set(this.rooms.roomsOfUser(userId).flatMap((r) => (r.guildId ? [r.guildId] : [])));
    for (const guildId of guildIds) {
      this.db
        .insert(dailyGuildMembers)
        .values({ guildId, userId, seenAt: now })
        .onConflictDoUpdate({ target: [dailyGuildMembers.guildId, dailyGuildMembers.userId], set: { seenAt: now } })
        .run();
    }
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
