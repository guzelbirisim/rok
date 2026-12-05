import type { Side } from '@rok/rules';
import { Chess } from 'chess.js';
import { type Blast, type BoardChange, pieceTier } from './boardFx';
import type { PromotionPiece } from './PromotionDialog';

export type MoveSound = 'move' | 'capture' | 'castle' | 'check';

/** One move between two positions: its sound, what it took and its promotion. */
export interface PlayedMove extends BoardChange<string, { type: PromotionPiece; side: Side }> {
  sound: MoveSound;
}

/**
 * Finds the legal move from `before` to `after` that went `from`→`to`: which sound it deserves,
 * the piece it took (en passant: on the square beside `to`) and a promotion. Returns null when the
 * two positions aren't one move apart (jumps in a replay, a new game, a reset), so those stay quiet.
 */
export function playedBetween(before: string, after: string, move: { from: string; to: string }): PlayedMove | null {
  let chess: Chess;
  try {
    chess = new Chess(before);
  } catch {
    return null;
  }
  const target = positionKey(after);
  const played = chess.moves({ verbose: true }).find((m) => m.from === move.from && m.to === move.to && positionKey(m.after) === target);
  if (!played) return null;
  chess.move(played);
  const castle = played.isKingsideCastle() || played.isQueensideCastle();
  const sound: MoveSound = chess.inCheck() ? 'check' : played.isCapture() ? 'capture' : castle ? 'castle' : 'move';
  const blasts: Blast<string>[] = played.captured
    ? [{ square: played.isEnPassant() ? `${played.to[0]}${played.from[1]}` : played.to, tier: pieceTier(played.captured) }]
    : [];
  const side: Side = played.color === 'w' ? 'white' : 'black';
  const promotion = played.promotion
    ? { square: played.to, from: played.from, piece: { type: played.promotion as PromotionPiece, side } }
    : null;
  return { sound, blasts, atomic: false, promotion };
}

/** FEN without the move counters, so clocks reset by servers don't break the match. */
function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}
