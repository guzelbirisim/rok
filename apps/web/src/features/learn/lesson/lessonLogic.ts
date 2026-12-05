import { checkpointStars, type LonePiece, lessonStars } from '@rok/rules';
import type { LessonStep } from '@rok/shared';
import { Chess } from 'chess.js';

/** What a finished lesson (or checkpoint) reports. */
export interface LessonResult {
  /** 0 only for a failed checkpoint; lessons always earn 1 to 3. */
  stars: number;
  /** Wrong moves, wrong answers, hints, and collect jumps over par (at most 2 per collect step). */
  mistakes: number;
  /** Graded steps (move, choose, collect) finished with no mistake and no hint. */
  solved: number;
  /** Number of graded steps. */
  graded: number;
  ms: number;
}

export type Grading = 'lesson' | 'checkpoint';

export const isGraded = (step: LessonStep) => step.kind !== 'explain';

/** Stars for a finished run: lessons lose one per mistake (spec decision 3), checkpoints count clean puzzles. */
export function resultStars(grading: Grading, mistakes: number, solved: number): number {
  return grading === 'checkpoint' ? checkpointStars(solved) : lessonStars(mistakes);
}

export type MoveVerdict = { ok: true; fen: string } | { ok: false; why: string | null };

/**
 * Judges the player's move at `ply` of a move step. The line must match exactly, except that
 * `accept: 'any-mate'` takes any mating move. A right move returns the position after it.
 */
export function judgeMove(step: Extract<LessonStep, { kind: 'move' }>, ply: number, fen: string, uci: string): MoveVerdict {
  const chess = new Chess(fen);
  try {
    chess.move(uciToMove(uci));
  } catch {
    return { ok: false, why: null };
  }
  const right = uci === step.line[ply] || (step.accept === 'any-mate' && chess.isCheckmate());
  return right ? { ok: true, fen: chess.fen() } : { ok: false, why: step.wrong?.[uci] ?? null };
}

/** Plays a scripted reply; null if it doesn't fit the position (bad content). */
export function playUci(fen: string, uci: string): string | null {
  const chess = new Chess(fen);
  try {
    chess.move(uciToMove(uci));
    return chess.fen();
  } catch {
    return null;
  }
}

export function uciToMove(uci: string): { from: string; to: string; promotion?: string } {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci.slice(4) } : {}) };
}

/** Side to move in a FEN. */
export const sideToMove = (fen: string): 'white' | 'black' => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** Where the player starts a move step: after the opponent's `setup` move when there is one. */
export function playerStart(step: Extract<LessonStep, { kind: 'move' }>): { fen: string; lastMove: { from: string; to: string } | null } {
  const after = step.setup ? playUci(step.fen, step.setup) : null;
  return after && step.setup
    ? { fen: after, lastMove: { from: step.setup.slice(0, 2), to: step.setup.slice(2, 4) } }
    : { fen: step.fen, lastMove: null };
}

/** A board for a `collect` step: the lone white piece, with blocked squares drawn as white pawns. No kings. */
export function collectFen(piece: LonePiece, at: string, blocked: readonly string[] = []): string {
  const grid: string[][] = Array.from({ length: 8 }, () => Array<string>(8).fill(''));
  const put = (sq: string, p: string) => {
    const f = sq.charCodeAt(0) - 97;
    const r = Number(sq[1]) - 1;
    const row = grid[7 - r];
    if (row && f >= 0 && f < 8) row[f] = p;
  };
  for (const sq of blocked) put(sq, 'P');
  put(at, piece);
  const rows = grid.map((row) => {
    let out = '';
    let empty = 0;
    for (const cell of row) {
      if (!cell) empty++;
      else {
        if (empty) out += empty;
        empty = 0;
        out += cell;
      }
    }
    return empty ? out + empty : out;
  });
  return `${rows.join('/')} w - - 0 1`;
}

/**
 * Whether lowercase `text` uses the lowercase chess word `term` (or a longer word starting with it, like
 * "forks" for "fork"). A word starts after a non-letter: `\b` only knows ASCII, so Turkish words starting
 * with ş or ç never matched.
 */
export function termIn(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<!\\p{L})${escaped}`, 'u').test(text);
}
