import { Chess, type PieceSymbol, type Square } from 'chess.js';

/** Piece values in pawns for exchanges. The king is huge, so capturing with it last never "pays" for it. */
export const SEE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/**
 * Static exchange evaluation: material the side to move wins (in pawns, from its view) by playing the
 * capture `uci` and letting both sides keep recapturing on that square with their least valuable piece,
 * each free to stop when going on would lose. X-rays count: a piece behind an attacker joins once the
 * front one has captured. Pins are ignored, as in every SEE.
 */
export function see(fen: string, uci: string): number {
  const board = new Chess(fen);
  const from = uci.slice(0, 2) as Square;
  const to = uci.slice(2, 4) as Square;
  const mover = board.get(from);
  if (!mover) throw new Error(`No piece on ${from}`);
  const victim = board.get(to);

  const gains: number[] = [victim ? SEE_VALUES[victim.type] : 0];
  let onSquare = mover;
  board.remove(from);
  board.remove(to);
  board.put(onSquare, to);
  let side = mover.color === 'w' ? 'b' : 'w';

  for (;;) {
    const attackers = board.attackers(to, side as 'w' | 'b');
    if (attackers.length === 0) break;
    let best: Square = attackers[0] as Square;
    for (const sq of attackers) {
      const p = board.get(sq);
      const cur = board.get(best);
      if (p && cur && SEE_VALUES[p.type] < SEE_VALUES[cur.type]) best = sq;
    }
    const attacker = board.get(best);
    if (!attacker) break;
    // A king may only take last: if the other side still covers the square, the capture is illegal.
    if (attacker.type === 'k' && board.attackers(to, side === 'w' ? 'b' : 'w').some((sq) => sq !== to)) break;
    gains.push(SEE_VALUES[onSquare.type] - (gains.at(-1) ?? 0));
    board.remove(best);
    board.remove(to);
    board.put(attacker, to);
    onSquare = attacker;
    side = side === 'w' ? 'b' : 'w';
  }

  for (let i = gains.length - 1; i > 0; i--) gains[i - 1] = -Math.max(-(gains[i - 1] ?? 0), gains[i] ?? 0);
  // `+ 0` turns -0 into 0.
  return (gains[0] ?? 0) + 0;
}
