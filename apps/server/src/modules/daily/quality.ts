import { setTimeout as sleep } from 'node:timers/promises';
import { type PositionEval, positionOutcome, replayMoves, reviewMoves, type Side, toWhiteEval } from '@rok/rules';
import { MOVE_QUALITIES, type MoveQuality } from '@rok/shared';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type ChessEngine, EngineBusyError } from '../../engine/engine';
import { captureError } from '../../platform/errors';
import { dailyAttempts } from './schema';

/** Engine queue owner of the background checks, so they share one round-robin turn. */
export const QUALITY_OWNER = 'daily-quality';
const QUALITY_DEPTH = 12;
const RETRY_MS = 5_000;

export interface AttemptKey {
  userId: string;
  day: number;
}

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

/**
 * Labels for the player's moves. `evals` holds the verdict on every position of the game (one more
 * than `moves`); the player made the first move, so their moves are the even indices.
 */
export function playerQuality(initialFen: string, moves: readonly string[], evals: readonly PositionEval[]): MoveQuality[] {
  const { steps } = replayMoves(initialFen, moves);
  const fens = [initialFen, ...steps.map((s) => s.fen)];
  const reviews = reviewMoves(moves, initialFen.split(' ')[1] === 'b' ? 'black' : 'white', evals, { fens });
  return reviews.flatMap((r, i) => (i % 2 === 0 ? [r?.classification ?? 'good'] : []));
}

export interface QualityTaggerDeps {
  db: Db;
  engine: ChessEngine;
  /** Wait before retrying when the engine is busy (default 5 s). */
  retryMs?: number;
  /** An attempt got its quality (boards that show it refresh). */
  onTagged?: () => void;
}

/**
 * Works out move quality for finished daily attempts in the background, one attempt at a time,
 * at low engine priority so live games always go first. The result is stored on the attempt, so
 * tiles other players see come from the server and can't be faked by a client.
 */
export class DailyQualityTagger {
  private readonly db: Db;
  private readonly engine: ChessEngine;
  private readonly retryMs: number;
  private readonly onTagged: () => void;
  private readonly queue: AttemptKey[] = [];
  private readonly queued = new Set<string>();
  private worker: Promise<void> | null = null;

  constructor(deps: QualityTaggerDeps) {
    this.db = deps.db;
    this.engine = deps.engine;
    this.retryMs = deps.retryMs ?? RETRY_MS;
    this.onTagged = deps.onTagged ?? (() => {});
  }

  /** Queues a finished attempt. */
  add(key: AttemptKey): void {
    const id = `${key.userId}:${key.day}`;
    if (this.queued.has(id)) return;
    this.queued.add(id);
    this.queue.push(key);
    this.worker ??= this.drain().finally(() => {
      this.worker = null;
    });
  }

  /** Restart recovery: queues every finished attempt that has no quality yet. */
  resume(): void {
    const rows = this.db
      .select({ userId: dailyAttempts.userId, day: dailyAttempts.day })
      .from(dailyAttempts)
      .where(and(ne(dailyAttempts.status, 'playing'), isNull(dailyAttempts.quality)))
      .orderBy(dailyAttempts.endedAt)
      .all();
    for (const row of rows) this.add(row);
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
        this.queued.delete(`${key.userId}:${key.day}`);
      } catch (err) {
        if (err instanceof EngineBusyError) {
          // Back of the line, and give the live games a moment.
          this.queue.push(key);
          await sleep(this.retryMs, undefined, { ref: false });
          continue;
        }
        // Anything else (the engine or database shutting down, a broken row): skip this attempt.
        // It keeps no quality, so the next start's resume() tries it again.
        this.queued.delete(`${key.userId}:${key.day}`);
        console.warn(`Daily move quality skipped ${key.userId}:${key.day}:`, err instanceof Error ? err.message : err);
        captureError(err, { job: 'daily-quality' });
      }
    }
  }

  private async tag({ userId, day }: AttemptKey): Promise<void> {
    const where = and(eq(dailyAttempts.userId, userId), eq(dailyAttempts.day, day));
    const row = this.db.select().from(dailyAttempts).where(where).get();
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
    const quality = encodeQuality(playerQuality(row.initialFen, moves, evals));
    this.db.update(dailyAttempts).set({ quality }).where(where).run();
    this.onTagged();
  }
}
