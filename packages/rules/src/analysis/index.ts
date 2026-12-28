import { otherSide, type Side } from '../standard';
import { type PositionEval, winPercentFor } from './eval';
import { isRecapture, isSacrifice, isTricky } from './special';

export * from './eval';
export * from './phases';
export { isSacrifice } from './special';

/** Chess.com's move types. */
export type Classification =
  | 'brilliant'
  | 'great'
  | 'tricky'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

/**
 * Minimum win% drop (from the mover's view) for each label below "excellent": the expected points cutoffs
 * chess.com publishes (0.02, 0.05, 0.10, 0.20). Its rating-dependent winning chances aren't public, so
 * `winPercent` stands in for them at every level.
 */
export const THRESHOLDS = { good: 2, inaccuracy: 5, mistake: 10, blunder: 20 } as const;

/** Winning chances from which a side counts as winning. */
const WINNING = 70;
/** So far ahead that a sacrifice proves nothing. */
const COMPLETELY_WINNING = 90;
/** Below this the mover stands badly, and a move there is neither brilliant nor great. */
const NOT_BAD = 45;

export interface MoveReview {
  /** Index into the game's moves. */
  index: number;
  uci: string;
  color: Side;
  classification: Classification;
  /** Mover's win% lost by this move (never negative). */
  drop: number;
  accuracy: number;
}

export interface SideSummary {
  /** Average move accuracy 0-100; null if the side has no analyzed moves. */
  accuracy: number | null;
  counts: Record<Classification, number>;
}

/**
 * Lichess's per-move accuracy from the mover's win% drop, clamped to 0-100.
 * Lichess then combines moves with a volatility-weighted and a harmonic mean;
 * we use a plain average per side, which is close for normal games but a bit kinder to
 * games with one big blunder.
 */
export function moveAccuracy(drop: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * Math.max(0, drop)) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/** The basic label from how much the move lost compared with the engine's choice. */
export function classify(played: string, best: string | null, drop: number): Classification {
  if (played === best) return 'best';
  if (drop >= THRESHOLDS.blunder) return 'blunder';
  if (drop >= THRESHOLDS.mistake) return 'mistake';
  if (drop >= THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (drop >= THRESHOLDS.good) return 'good';
  return 'excellent';
}

export interface ReviewContext {
  /** Position before each move (FEN), for spotting sacrifices, threats and recaptures. */
  fens?: readonly string[];
  /** True when the position after move `index` is a named opening position. */
  inBook?: (index: number) => boolean;
  /**
   * Finished reviews by the position after the move. Pass the same map while the analysis of one game grows
   * (same moves, fens and book), so each move is judged once rather than on every new position.
   */
  known?: WeakMap<PositionEval, MoveReview>;
}

/** A move that cost something. */
export function isError(c: Classification): boolean {
  return c === 'inaccuracy' || isMistake(c);
}

/** An error worth going back to: mistakes, misses and blunders. */
export function isMistake(c: Classification): boolean {
  return c === 'mistake' || c === 'miss' || c === 'blunder';
}

/**
 * Reviews every move whose before and after positions are analyzed.
 * `evals[i]` is the position before move i (so `evals` has one more entry than `moves`).
 * On top of the basic labels, chess.com's special ones, in this order:
 * - book: opening theory, unless it is a real mistake;
 * - brilliant: a sound piece sacrifice that doesn't leave the mover badly placed, in a game that wasn't won anyway;
 * - great: the only good move (every other one would be a blunder), when that decides whether the mover is winning;
 * - miss: gives back what the opponent's mistake offered, or lets a forced mate go, without ending up worse than that;
 * - tricky: a good move or inaccuracy whose threat the opponent can answer in only one good way.
 * Great and tricky need the second-best line (`PositionEval.second`).
 */
export function reviewMoves(
  moves: readonly string[],
  firstMover: Side,
  evals: readonly (PositionEval | undefined)[],
  context: ReviewContext = {},
): (MoveReview | null)[] {
  const out: (MoveReview | null)[] = [];
  moves.forEach((uci, index) => {
    const before = evals[index];
    const after = evals[index + 1];
    if (!before || !after) {
      out.push(null);
      return;
    }
    const known = context.known?.get(after);
    if (known) {
      out.push(known);
      return;
    }
    const color = index % 2 === 0 ? firstMover : otherSide(firstMover);
    const win = winPercentFor(before.eval, color);
    const drop = Math.max(0, win - winPercentFor(after.eval, color));
    const review: MoveReview = { index, uci, color, classification: classify(uci, before.best, drop), drop, accuracy: moveAccuracy(drop) };
    if (context.inBook?.(index) && drop < THRESHOLDS.mistake) review.classification = 'book';
    else
      review.classification =
        special(review, before, after, out[index - 1] ?? null, moves[index - 1], context.fens) ?? review.classification;
    context.known?.set(after, review);
    out.push(review);
  });
  return out;
}

function special(
  { index, uci, color, classification, drop }: MoveReview,
  before: PositionEval,
  after: PositionEval,
  previous: MoveReview | null,
  previousMove: string | undefined,
  fens: readonly string[] | undefined,
): Classification | null {
  const win = winPercentFor(before.eval, color);
  const winAfter = winPercentFor(after.eval, color);
  const fen = fens?.[index];

  if (classification === 'best' || classification === 'excellent') {
    // A forced move is nobody's find, and mate on the board speaks for itself.
    const mated = after.eval.type === 'mate' && after.eval.moves === 0;
    if (before.second === null || mated || winAfter < NOT_BAD) return null;
    const second = before.second && winPercentFor(before.second, color);
    // What the mover had without this move.
    const otherwise = classification === 'best' && second !== undefined ? second : win;
    if (fen && otherwise < COMPLETELY_WINNING && isSacrifice(fen, uci)) return 'brilliant';
    if (classification !== 'best' || second === undefined || second >= WINNING || win - second < THRESHOLDS.blunder) return null;
    const fenBefore = fens?.[index - 1];
    return fenBefore && previousMove && isRecapture(fenBefore, previousMove, uci) ? null : 'great';
  }

  if (isMistake(classification)) {
    const lostMate = before.eval.type === 'mate' && winAfter >= NOT_BAD;
    const gift = previous && isMistake(previous.classification) ? previous.drop : 0;
    const gaveBack = gift > 0 && win >= WINNING && winAfter < WINNING && winAfter >= win - gift - THRESHOLDS.inaccuracy;
    return lostMate || gaveBack ? 'miss' : null;
  }

  // Good or inaccuracy. The cheap test first: does the opponent have to find one move?
  const opponent = otherSide(color);
  if (!fen || !before.best || !after.second) return null;
  if (winPercentFor(after.eval, opponent) - winPercentFor(after.second, opponent) < THRESHOLDS.mistake) return null;
  const fenBefore = fens?.[index - 1];
  if (fenBefore && previousMove && isRecapture(fenBefore, previousMove, uci)) return null;
  return drop < THRESHOLDS.mistake && isTricky(fen, uci, before.best) ? 'tricky' : null;
}

const NO_COUNTS: Record<Classification, number> = {
  brilliant: 0,
  great: 0,
  tricky: 0,
  best: 0,
  excellent: 0,
  good: 0,
  book: 0,
  inaccuracy: 0,
  mistake: 0,
  miss: 0,
  blunder: 0,
};

export function summarize(reviews: readonly (MoveReview | null)[], color: Side): SideSummary {
  const mine = reviews.filter((r): r is MoveReview => r !== null && r.color === color);
  const counts = { ...NO_COUNTS };
  for (const r of mine) counts[r.classification]++;
  return { accuracy: mine.length ? mine.reduce((sum, r) => sum + r.accuracy, 0) / mine.length : null, counts };
}
