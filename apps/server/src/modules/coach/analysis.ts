import { setTimeout as sleep } from 'node:timers/promises';
import {
  type EngineScore,
  type PositionEval,
  positionOutcome,
  replayMoves,
  type SearchResult,
  type Side,
  START_FEN,
  toWhiteEval,
  winPercentFor,
} from '@rok/rules';
import { type GameRecord, type LibraryTheme, type OpeningCourseId, type PlayerInfo, WEAK_SPOTS_WINDOW } from '@rok/shared';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type ChessEngine, EngineBusyError } from '../../engine/engine';
import { captureError } from '../../platform/errors';
import type { EventBus } from '../../platform/events';
import type { GamesService } from '../games/service';
import { REVIEW_VERSION, reviewGame, type Tactic } from './review';
import { coachPuzzles, coachReviews } from './schema';

declare module '../../platform/events' {
  interface AppEvents {
    /** The coach stored a review of one of the player's games (the openings module checks deviations). */
    'coach.reviewed': { userId: string; gameId: string };
  }
}

/** Engine queue owner: one round-robin turn for all coach work, behind live games (low priority). */
export const COACH_OWNER = 'coach';
const DEPTH = 12;
const RETRY_MS = 5_000;
/** Own-game puzzles: a missed chance worth this much win%, a line of at most 3 player moves, each this far ahead of the second line. */
const PUZZLE_DROP = 20;
const PUZZLE_GAP = 15;
const PUZZLE_MOVES = 3;
const PUZZLES_PER_GAME = 2;
/** Recent games are listed at most this often per player (overview calls ask on every visit). */
const LIST_EVERY_MS = 30_000;

export const coachTopic = (userId: string) => `coach:${userId}`;

const PUZZLE_THEMES: Record<Tactic, LibraryTheme> = { fork: 'fork', pin: 'pin', 'back-rank': 'backRankMate' };

export type OpeningLookup = (moves: readonly string[], color: Side) => { name: string; course: OpeningCourseId | null } | null;

export interface CoachAnalysisDeps {
  db: Db;
  engine: ChessEngine;
  games: GamesService;
  events: EventBus;
  openingOf?: OpeningLookup;
  now?: () => number;
  retryMs?: number;
}

/** The player's side in a stored game, or null when they aren't on the board (an import of other people's game). */
export function sideOfUser(game: Pick<GameRecord, 'white' | 'black'>, userId: string): Side | null {
  const is = (p: PlayerInfo) =>
    (p.kind === 'user' && p.user.id === userId) || (p.kind === 'team' && p.members.some((m) => m.id === userId));
  return is(game.white) ? 'white' : is(game.black) ? 'black' : null;
}

export function playerName(p: PlayerInfo): string {
  switch (p.kind) {
    case 'user':
      return p.user.name;
    case 'ai':
      return `the level ${p.level} bot`;
    case 'team':
      return p.name;
    case 'external':
      return p.name;
  }
}

const winFor = (score: EngineScore) => winPercentFor(toWhiteEval(score, 'white'), 'white');

/**
 * The solution of an own-game puzzle from `fen` (player to move): the engine's best move while it beats the
 * second line by 15 win% or more, with the engine's replies in between, at most 3 player moves. Ends on a
 * player move; empty when even the first move isn't clearly best.
 */
export async function puzzleLine(search: (moves: string[], multipv: number) => Promise<SearchResult>, fen: string): Promise<string[]> {
  const line: string[] = [];
  let reply: string | null = null;
  for (let k = 0; k < PUZZLE_MOVES; k++) {
    const at = reply ? [...line, reply] : line;
    const res = await search(at, 2);
    const [a, b] = res.lines;
    const move = a?.pv[0];
    if (!a || !move) break;
    if (b && winFor(a.score) - winFor(b.score) < PUZZLE_GAP) break;
    if (reply) line.push(reply);
    line.push(move);
    if (k === PUZZLE_MOVES - 1 || positionOutcome(replayMoves(fen, line).chess)) break;
    reply = a.pv[1] ?? (await search(line, 1)).bestmove;
    if (!reply || positionOutcome(replayMoves(fen, [...line, reply]).chess)) break;
  }
  return line;
}

/**
 * The coach's background job (spec, Analysis job): reviews a player's latest 20 standard games one at a time
 * on the engine pool at low priority and depth 12, stores one review per game and player, cuts puzzles from
 * big missed chances, then emits `coach.reviewed` and wakes the weak-spots screen.
 */
export class CoachAnalysis {
  private readonly db: Db;
  private readonly engine: ChessEngine;
  private readonly games: GamesService;
  private readonly events: EventBus;
  private readonly openingOf: OpeningLookup;
  private readonly now: () => number;
  private readonly retryMs: number;
  private readonly queue: { userId: string; gameId: string }[] = [];
  private readonly queued = new Set<string>();
  private readonly listed = new Map<string, number>();
  private worker: Promise<void> | null = null;

  constructor(deps: CoachAnalysisDeps) {
    this.db = deps.db;
    this.engine = deps.engine;
    this.games = deps.games;
    this.events = deps.events;
    this.openingOf = deps.openingOf ?? (() => null);
    this.now = deps.now ?? Date.now;
    this.retryMs = deps.retryMs ?? RETRY_MS;
  }

  /** The player's latest standard games they played in, newest first (at most 20). */
  latestGames(userId: string): { id: string; endedAt: number }[] {
    const out: { id: string; endedAt: number }[] = [];
    let cursor: string | undefined;
    // Pages of 50 until 20 fit, skipping other modes and unfinished games; a few pages at most.
    for (let page = 0; page < 4 && out.length < WEAK_SPOTS_WINDOW; page++) {
      const { games, nextCursor } = this.games.listForUser(userId, 50, cursor);
      for (const g of games) {
        if (out.length < WEAK_SPOTS_WINDOW && g.mode === 'standard' && g.result !== null && sideOfUser(g, userId))
          out.push({ id: g.id, endedAt: g.endedAt });
      }
      if (!nextCursor) break;
      cursor = nextCursor;
    }
    return out;
  }

  /** Latest games still without a current review. */
  pending(userId: string): string[] {
    const reviewed = new Set(
      this.db
        .select({ gameId: coachReviews.gameId })
        .from(coachReviews)
        .where(and(eq(coachReviews.userId, userId), eq(coachReviews.version, REVIEW_VERSION)))
        .all()
        .map((r) => r.gameId),
    );
    return this.latestGames(userId)
      .map((g) => g.id)
      .filter((id) => !reviewed.has(id));
  }

  /** Queues the player's unreviewed latest games; returns how many are waiting. `force` skips the rate limit. */
  queueUser(userId: string, force = false): number {
    const now = this.now();
    if (!force && now - (this.listed.get(userId) ?? -Infinity) < LIST_EVERY_MS) return this.waiting(userId);
    this.listed.set(userId, now);
    // Oldest first, so the bars fill in game order.
    for (const gameId of this.pending(userId).reverse()) this.add(userId, gameId);
    return this.waiting(userId);
  }

  /** Games of this player in the queue (including the one being reviewed). */
  waiting(userId: string): number {
    let n = 0;
    for (const key of this.queued) if (key.startsWith(`${userId}:`)) n++;
    return n;
  }

  /** Resolves once the queue is empty (tests). */
  async idle(): Promise<void> {
    while (this.worker) await this.worker;
  }

  private add(userId: string, gameId: string): void {
    const key = `${userId}:${gameId}`;
    if (this.queued.has(key)) return;
    this.queued.add(key);
    this.queue.push({ userId, gameId });
    this.worker ??= this.drain().finally(() => {
      this.worker = null;
    });
  }

  private async drain(): Promise<void> {
    for (;;) {
      const job = this.queue.shift();
      if (!job) return;
      const key = `${job.userId}:${job.gameId}`;
      try {
        await this.review(job.userId, job.gameId);
        this.queued.delete(key);
      } catch (err) {
        if (err instanceof EngineBusyError) {
          this.queue.push(job);
          await sleep(this.retryMs, undefined, { ref: false });
          continue;
        }
        // The engine shutting down or a broken game: skip it; the next visit queues it again.
        this.queued.delete(key);
        console.warn(`Coach review skipped ${key}:`, err instanceof Error ? err.message : err);
        captureError(err, { job: 'coach-review' });
      }
    }
  }

  private search(fen: string, moves: readonly string[], multipv: number): Promise<SearchResult> {
    return this.engine.search({ fen, moves, depth: DEPTH, multipv }, { owner: COACH_OWNER, priority: 'low' });
  }

  private async review(userId: string, gameId: string): Promise<void> {
    const game = this.games.get(gameId);
    const color = game ? sideOfUser(game, userId) : null;
    if (!game || !color) return;
    const { moves, initialFen } = game;
    const { steps, chess } = replayMoves(initialFen, moves);
    const outcome = positionOutcome(chess);
    const first: Side = initialFen.split(' ')[1] === 'b' ? 'black' : 'white';
    const evals: PositionEval[] = [];
    for (let ply = 0; ply <= moves.length; ply++) {
      const turn: Side = (ply % 2 === 0) === (first === 'white') ? 'white' : 'black';
      if (ply === moves.length && outcome) {
        const mated = outcome.termination === 'checkmate';
        evals.push({ eval: mated ? toWhiteEval({ mate: 0 }, turn) : { type: 'cp', value: 0 }, best: null });
        break;
      }
      const res = await this.search(initialFen, moves.slice(0, ply), 1);
      evals.push({ eval: toWhiteEval(res.lines[0]?.score ?? { cp: 0 }, turn), best: res.bestmove });
    }

    const opponent = color === 'white' ? game.black : game.white;
    const review = reviewGame({
      initialFen,
      moves,
      evals,
      color,
      moveTimes: game.moveTimes,
      timeControl: game.timeControl,
      result: game.result,
      termination: game.termination,
      botLevel: opponent.kind === 'ai' ? opponent.level : null,
      opening: initialFen === START_FEN ? this.openingOf(moves, color) : null,
    });

    const fens = [initialFen, ...steps.map((s) => s.fen)];
    const chances = review.missed
      .filter((m) => m.drop >= PUZZLE_DROP && m.index >= 1)
      .sort((a, b) => b.drop - a.drop)
      .slice(0, PUZZLES_PER_GAME);
    const puzzles: (typeof coachPuzzles.$inferInsert)[] = [];
    for (const chance of chances) {
      const fen = fens[chance.index]!;
      const line = await puzzleLine((ms, multipv) => this.search(fen, ms, multipv), fen);
      if (line.length === 0) continue;
      puzzles.push({
        id: `own-${gameId}-${chance.index}`,
        userId,
        gameId,
        ply: chance.index,
        fen: fens[chance.index - 1]!,
        moves: [moves[chance.index - 1]!, ...line].join(' '),
        theme: PUZZLE_THEMES[chance.motif],
        opponent: playerName(opponent),
        playedAt: game.endedAt,
      });
    }

    const row = {
      gameId,
      userId,
      color,
      version: REVIEW_VERSION,
      quality: review.quality,
      motifs: review.motifs,
      phases: review.phases,
      endedAt: game.endedAt,
      at: this.now(),
    };
    this.db.transaction((tx) => {
      tx.insert(coachReviews)
        .values(row)
        .onConflictDoUpdate({ target: [coachReviews.gameId, coachReviews.userId], set: row })
        .run();
      for (const p of puzzles) tx.insert(coachPuzzles).values(p).onConflictDoNothing().run();
    });
    this.events.emit('coach.reviewed', { userId, gameId });
    this.events.notify(coachTopic(userId));
  }
}
