import { Chess, type PieceSymbol } from 'chess.js';
import type { EngineScore } from '../engine';
import { otherSide, type Side, uciToMove } from '../standard';

/**
 * Evaluation from White's point of view. `mate.moves` counts moves until mate;
 * 0 means the position on the board is already checkmate.
 */
export type Eval = { type: 'cp'; value: number } | { type: 'mate'; moves: number; winner: Side };

/** Engine verdict on one position of the game. */
export interface PositionEval {
  eval: Eval;
  /** Engine's best move in UCI; null when the game is over in this position. */
  best: string | null;
}

export type Classification = 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book' | 'inaccuracy' | 'mistake' | 'blunder';

/** Minimum win% drop (from the mover's view) for each label. */
export const THRESHOLDS = { excellent: 2, inaccuracy: 10, mistake: 20, blunder: 30 } as const;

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

/** Converts an engine score (side to move's view) to White's view. */
export function toWhiteEval(score: EngineScore, turn: Side): Eval {
  if ('cp' in score) return { type: 'cp', value: turn === 'white' ? score.cp : -score.cp };
  // UCI "mate 0" means the side to move is mated; negative means the side to move gets mated.
  const winner = score.mate > 0 ? turn : otherSide(turn);
  return { type: 'mate', moves: Math.abs(score.mate), winner };
}

/**
 * White's winning chances 0-100 (Lichess's model). Centipawns are capped at +-1000
 * like Lichess does, so a +12 and a +25 position count the same.
 */
export function winPercent(ev: Eval): number {
  if (ev.type === 'mate') return ev.winner === 'white' ? 100 : 0;
  const cp = Math.max(-1000, Math.min(1000, ev.value));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** `side`'s winning chances 0-100. */
export function winPercentFor(ev: Eval, side: Side): number {
  const white = winPercent(ev);
  return side === 'white' ? white : 100 - white;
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
  if (drop < THRESHOLDS.excellent) return 'excellent';
  return 'good';
}

const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Whether the move leaves a piece (knight or bigger) where the opponent can win it:
 * attacked by something cheaper, or attacked and undefended, without having taken as much first.
 */
export function isSacrifice(fenBefore: string, uci: string): boolean {
  const chess = new Chess(fenBefore);
  const move = chess.move(uciToMove(uci));
  const value = PIECE_VALUES[move.promotion ?? move.piece];
  const taken = move.captured ? PIECE_VALUES[move.captured] : 0;
  if (value < 3 || taken >= value || chess.isCheckmate()) return false;
  const attackers = chess.attackers(move.to, chess.turn());
  if (attackers.length === 0) return false;
  const cheaper = attackers.some((sq) => {
    const piece = chess.get(sq);
    return piece !== undefined && PIECE_VALUES[piece.type] < value && piece.type !== 'k';
  });
  return cheaper || chess.attackers(move.to, move.color).length === 0;
}

export interface ReviewContext {
  /** Position before each move (FEN), for spotting sacrifices. */
  fens?: readonly string[];
  /** True when the position after move `index` is a named opening position. */
  inBook?: (index: number) => boolean;
}

function isError(c: Classification): boolean {
  return c === 'inaccuracy' || c === 'mistake' || c === 'blunder';
}

/**
 * Reviews every move whose before and after positions are analyzed.
 * `evals[i]` is the position before move i (so `evals` has one more entry than `moves`).
 * On top of the basic labels: opening theory is "book", a sound sacrifice is "brilliant",
 * and the best reply to the opponent's mistake or blunder is "great".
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
    const color = index % 2 === 0 ? firstMover : otherSide(firstMover);
    const moverBefore = winPercentFor(before.eval, color);
    const moverAfter = winPercentFor(after.eval, color);
    const drop = Math.max(0, moverBefore - moverAfter);
    let classification = classify(uci, before.best, drop);
    const sound = classification === 'best' || classification === 'excellent';
    const fen = context.fens?.[index];
    if (context.inBook?.(index) && !isError(classification)) classification = 'book';
    else if (sound && fen && moverBefore < 95 && moverAfter >= 50 && isSacrifice(fen, uci)) classification = 'brilliant';
    else if (classification === 'best' && out[index - 1] && ['mistake', 'blunder'].includes(out[index - 1]!.classification)) {
      classification = 'great';
    }
    out.push({ index, uci, color, classification, drop, accuracy: moveAccuracy(drop) });
  });
  return out;
}

const NO_COUNTS: Record<Classification, number> = {
  brilliant: 0,
  great: 0,
  best: 0,
  excellent: 0,
  good: 0,
  book: 0,
  inaccuracy: 0,
  mistake: 0,
  blunder: 0,
};

export function summarize(reviews: readonly (MoveReview | null)[], color: Side): SideSummary {
  const mine = reviews.filter((r): r is MoveReview => r !== null && r.color === color);
  const counts = { ...NO_COUNTS };
  for (const r of mine) counts[r.classification]++;
  return { accuracy: mine.length ? mine.reduce((sum, r) => sum + r.accuracy, 0) / mine.length : null, counts };
}

/** Short eval label: "+1.2", "-0.4", "0.0", "+M3", "-M2", "#". */
export function formatEval(ev: Eval): string {
  if (ev.type === 'mate') return ev.moves === 0 ? '#' : `${ev.winner === 'white' ? '+' : '-'}M${ev.moves}`;
  const pawns = ev.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/** "Better was Nf3, about +1.2" / "Better was Qh7+, White mates in 2". */
export function betterMoveText(san: string, ev: Eval): string {
  if (ev.type === 'mate') {
    const side = ev.winner === 'white' ? 'White' : 'Black';
    return `Better was ${san}, ${side} mates in ${ev.moves}`;
  }
  return `Better was ${san}, about ${formatEval(ev)}`;
}
