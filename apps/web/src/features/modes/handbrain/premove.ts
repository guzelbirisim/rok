import type { MoveInput } from '@rok/rules';
import { HAND_BRAIN_PIECES, type HandBrainPiece } from '@rok/shared';
import type { Premove } from '@/boards/premove';

export type HandPremoveDecision = { kind: 'wait' } | { kind: 'play'; move: MoveInput } | { kind: 'drop' };

/**
 * A hand's queued move once its team's turn comes: wait while the brain is still picking (no legal
 * moves yet), play it if the called piece allows it, otherwise drop it (wrong piece, or no longer legal).
 * `legalMoves` are the hand's moves now, already narrowed to the called piece.
 */
export function decideHandPremove(legalMoves: readonly string[], premove: Premove): HandPremoveDecision {
  if (legalMoves.length === 0) return { kind: 'wait' };
  const base = `${premove.from}${premove.to}`;
  if (legalMoves.includes(base)) return { kind: 'play', move: { from: premove.from, to: premove.to } };
  const promotion = premove.promotion ?? 'q';
  return legalMoves.includes(`${base}${promotion}`)
    ? { kind: 'play', move: { from: premove.from, to: premove.to, promotion } }
    : { kind: 'drop' };
}

/** The piece types `color` has on the board (`fen`), which a brain may call ahead. */
export function piecesOnBoard(fen: string, color: 'white' | 'black'): HandBrainPiece[] {
  const placement = fen.split(' ')[0] ?? '';
  const letters = new Set(
    [...placement].filter((ch) => (color === 'white' ? ch >= 'A' && ch <= 'Z' : ch >= 'a' && ch <= 'z')).map((ch) => ch.toLowerCase()),
  );
  return HAND_BRAIN_PIECES.filter((p) => letters.has(p));
}
