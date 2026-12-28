import { setTimeout as sleep } from 'node:timers/promises';
import {
  otherSide,
  type PositionEval,
  positionOutcome,
  replayMoves,
  reviewMoves,
  type Side,
  summarize,
  toWhiteEval,
  winPercentFor,
} from '@rok/rules';
import { accuracyStars, MOVE_QUALITIES, type MoveQuality } from '@rok/shared';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type ChessEngine, EngineBusyError } from '../../engine/engine';
import { captureError } from '../../platform/errors';
import type { GamesService } from '../games/service';
import { type RunRow, runTable } from './schema';

/** Engine queue owner of the background checks, so they share one round-robin turn. */
export const QUALITY_OWNER = 'daily-quality';
const QUALITY_DEPTH = 12;
const RETRY_MS = 5_000;

/** A finished run: `startedAt` tells practice runs of one day apart. */
export interface RunKey {
  userId: string;
  day: number;
  startedAt: number;
  practice: boolean;
}

const idOf = ({ userId, day, startedAt, practice }: RunKey) => `${userId}:${day}:${startedAt}:${practice}`;

/** The stored column: one label per player move, space-separated. */
export function encodeQuality(labels: readonly MoveQuality[]): string {
  return labels.join(' ');
}

/** Labels from the stored column; null when not checked yet (or the value is unreadable). */
export function decodeQuality(value: string | null): MoveQuality[] | null {
  if (value === null) return null;
  if (value === '') return [];
  const labels = value.split(' ');
  return labels.every((l): l is MoveQuality => (MOVE_QUALITIES as readonly string[]).includes(l)) ? labels : null;
}

/** What the engine's look at a finished run says about the player's moves. */
export interface RunGrade {
  quality: MoveQuality[];
  /** Rounded, so the stars match the number players see; null when they made no move. */
  accuracy: number | null;
  /** The computer's winning chances at the start and after each player move. */
  botHealth: number[];
}

/**
 * Grades a run like the game review does. `evals` holds the verdict on every position of the game (one
 * more than `moves`); the player made the first move, so their moves are the even indices.
 */
export function gradeRun(initialFen: string, moves: readonly string[], evals: readonly PositionEval[]): RunGrade {
  const { steps } = replayMoves(initialFen, moves);
  const fens = [initialFen, ...steps.map((s) => s.fen)];
  const player: Side = initialFen.split(' ')[1] === 'b' ? 'black' : 'white';
  const reviews = reviewMoves(moves, player, evals, { fens });
  const { accuracy } = summarize(reviews, player);
  return {
    quality: reviews.flatMap((r, i) => (i % 2 === 0 ? [r?.classification ?? 'good'] : [])),
    accuracy: accuracy === null ? null : Math.round(accuracy),
    botHealth: evals.flatMap((e, ply) => (ply === 0 || ply % 2 === 1 ? [Math.round(winPercentFor(e.eval, otherSide(player)))] : [])),
  };
}

export interface QualityTaggerDeps {
  db: Db;
  engine: ChessEngine;
  games: GamesService;
  /** Wait before retrying when the engine is busy (default 5 s). */
  retryMs?: number;
  /** A run that counts got its grade (boards that show it refresh). */
  onTagged?: () => void;
}

/**
 * Works out move quality, accuracy and stars for finished daily runs in the background, one at a time,
 * at low engine priority so live games always go first. The result is stored on the run, so what other
 * players see comes from the server and can't be faked by a client.
 */
export class DailyQualityTagger {
  private readonly db: Db;
  private readonly engine: ChessEngine;
  private readonly games: GamesService;
  private readonly retryMs: number;
  private readonly onTagged: () => void;
  private readonly queue: RunKey[] = [];
  private readonly queued = new Set<string>();
  private worker: Promise<void> | null = null;

  constructor(deps: QualityTaggerDeps) {
    this.db = deps.db;
    this.engine = deps.engine;
    this.games = deps.games;
    this.retryMs = deps.retryMs ?? RETRY_MS;
    this.onTagged = deps.onTagged ?? (() => {});
  }

  /** Queues a finished run. */
  add(key: RunKey): void {
    const id = idOf(key);
    if (this.queued.has(id)) return;
    this.queued.add(id);
    this.queue.push(key);
    this.worker ??= this.drain().finally(() => {
      this.worker = null;
    });
  }

  /** Restart recovery: queues every finished run that has no quality yet. */
  resume(): void {
    for (const practice of [false, true]) {
      const table = runTable(practice);
      const rows = this.db
        .select({ userId: table.userId, day: table.day, startedAt: table.startedAt })
        .from(table)
        .where(and(ne(table.status, 'playing'), isNull(table.quality)))
        .orderBy(table.endedAt)
        .all();
      for (const row of rows) this.add({ ...row, practice });
    }
  }

  /** Resolves once the queue is empty (tests). */
  async idle(): Promise<void> {
    while (this.worker) await this.worker;
  }

  private async drain(): Promise<void> {
    for (;;) {
      const key = this.queue.shift();
      if (!key) return;
      try {
        await this.tag(key);
        this.queued.delete(idOf(key));
      } catch (err) {
        if (err instanceof EngineBusyError) {
          // Back of the line, and give the live games a moment.
          this.queue.push(key);
          await sleep(this.retryMs, undefined, { ref: false });
          continue;
        }
        // Anything else (the engine or database shutting down, a broken row): skip this attempt.
        // It keeps no quality, so the next start's resume() tries it again.
        this.queued.delete(idOf(key));
        console.warn(`Daily move quality skipped ${idOf(key)}:`, err instanceof Error ? err.message : err);
        captureError(err, { job: 'daily-quality' });
      }
    }
  }

  private async tag({ userId, day, startedAt, practice }: RunKey): Promise<void> {
    const table = runTable(practice);
    const where = and(eq(table.userId, userId), eq(table.day, day), eq(table.startedAt, startedAt));
    const row: RunRow | undefined = this.db.select().from(table).where(where).get();
    if (!row || row.status === 'playing' || row.quality !== null) return;
    const moves = row.moves ? row.moves.split(' ') : [];
    const { chess } = replayMoves(row.initialFen, moves);
    // Only the last position can be over; the game stopped there.
    const outcome = positionOutcome(chess);
    const evals: PositionEval[] = [];
    for (let ply = 0; ply <= moves.length; ply++) {
      const turn: Side = (row.initialFen.split(' ')[1] === 'b') === (ply % 2 === 0) ? 'black' : 'white';
      if (ply === moves.length && outcome) {
        const mated = outcome.termination === 'checkmate';
        evals.push({ eval: mated ? toWhiteEval({ mate: 0 }, turn) : { type: 'cp', value: 0 }, best: null });
        break;
      }
      const result = await this.engine.search(
        { fen: row.initialFen, moves: moves.slice(0, ply), depth: QUALITY_DEPTH, multipv: 1 },
        { owner: QUALITY_OWNER, priority: 'low' },
      );
      evals.push({ eval: toWhiteEval(result.lines[0]?.score ?? { cp: 0 }, turn), best: result.bestmove });
    }
    const { quality, accuracy, botHealth } = gradeRun(row.initialFen, moves, evals);
    // Misses, and wins from before accuracy counted, have their stars already.
    const stars = row.stars ?? accuracyStars(accuracy ?? 0);
    this.db.transaction((tx) => {
      tx.update(table)
        .set({ quality: encodeQuality(quality), accuracy, stars, botHealth: botHealth.join(' ') })
        .where(where)
        .run();
      if (row.gameId && row.stars === null) this.games.setQuestStars(row.gameId, stars);
    });
    if (!practice) this.onTagged();
  }
}
