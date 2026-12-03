import { Chess } from 'chess.js';

export type MoveSound = 'move' | 'capture' | 'castle' | 'check';

/**
 * Which sound a position change deserves: finds the legal move from `before` to `after` that
 * went `from`→`to`. Returns null when the two positions aren't one move apart (jumps in a replay,
 * a new game, a reset), so those stay silent.
 */
export function moveSoundBetween(before: string, after: string, move: { from: string; to: string }): MoveSound | null {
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
  if (chess.inCheck()) return 'check';
  if (played.isCapture()) return 'capture';
  if (played.isKingsideCastle() || played.isQueensideCastle()) return 'castle';
  return 'move';
}

/** FEN without the move counters, so clocks reset by servers don't break the match. */
function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}
