import type { MoveInput } from '@rok/rules';
import { HAND_BRAIN_PIECES, type HandBrainPiece } from '@rok/shared';
import { type Premove, premoveAmong } from '@/boards/premove';
import type { PremoveDecision } from '@/stores/premoves';

/**
 * A hand's next queued move once its team's turn comes: wait while the brain is still picking (no legal
 * moves yet), play it if the called piece allows it, otherwise drop it (wrong piece, or no longer legal).
 * `legalMoves` are the hand's moves now, already narrowed to the called piece.
 */
export function decideHandPremove(legalMoves: readonly string[], premove: Premove): PremoveDecision<MoveInput> {
  if (legalMoves.length === 0) return { kind: 'wait' };
  const move = premoveAmong(legalMoves, premove);
  return move ? { kind: 'play', move } : { kind: 'drop' };
}

/** The piece types `color` has on the board (`fen`), which a brain may call ahead. */
export function piecesOnBoard(fen: string, color: 'white' | 'black'): HandBrainPiece[] {
  const placement = fen.split(' ')[0] ?? '';
  const letters = new Set(
    [...placement].filter((ch) => (color === 'white' ? ch >= 'A' && ch <= 'Z' : ch >= 'a' && ch <= 'z')).map((ch) => ch.toLowerCase()),
  );
  return HAND_BRAIN_PIECES.filter((p) => letters.has(p));
}
