import type { EngineScore } from '../engine';
import { otherSide, type Side } from '../standard';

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
  /**
   * Evaluation of the engine's second-best move: how much depends on finding the best one.
   * null when only one move is legal, absent when the engine looked for one line only.
   */
  second?: Eval | null;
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

/** Short eval label: "+1.2", "-0.4", "0.0", "+M3", "-M2", "#". */
export function formatEval(ev: Eval): string {
  if (ev.type === 'mate') return ev.moves === 0 ? '#' : `${ev.winner === 'white' ? '+' : '-'}M${ev.moves}`;
  const pawns = ev.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}
