/** The "box" of the queen and rook mates (spec, Endgames; canvas 07). */

export interface KingBox {
  /** The lone king's region, its own square included, as square names. */
  squares: string[];
  size: number;
}

const FILES = 'abcdefgh';

/**
 * The connected area the lone king can walk to without crossing the rank or file of the attacking queen
 * or rook. Those two lines are the box's walls; the queen's diagonals don't count, as in the classic box
 * method (a queen on c3 against a king on d6 leaves the 25 squares d4 to h8). A wall stops at the
 * attacker's own king, which blocks the line. Null unless one side has only a king and the other a king
 * and exactly one queen or rook.
 */
export function kingBox(fen: string): KingBox | null {
  const placement = fen.trim().split(/\s+/)[0] ?? '';
  const board: string[] = [];
  for (const row of placement.split('/').reverse())
    for (const ch of row) board.push(...(ch >= '1' && ch <= '8' ? Array<string>(Number(ch)).fill('') : [ch]));
  if (board.length !== 64) return null;
  const others = board.flatMap((ch, sq) => (ch && ch.toLowerCase() !== 'k' ? [sq] : []));
  const attacker = others[0];
  if (others.length !== 1 || attacker === undefined || !'qr'.includes((board[attacker] as string).toLowerCase())) return null;
  const strongWhite = board[attacker] === (board[attacker] as string).toUpperCase();
  const lone = board.indexOf(strongWhite ? 'k' : 'K');
  const ownKing = board.indexOf(strongWhite ? 'K' : 'k');
  if (lone < 0 || ownKing < 0) return null;

  const wall = new Set<number>([attacker]);
  for (const [df, dr] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    let f = (attacker & 7) + df;
    let r = (attacker >> 3) + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8 && r * 8 + f !== ownKing) {
      wall.add(r * 8 + f);
      f += df;
      r += dr;
    }
  }

  const seen = new Set<number>([lone]);
  const queue = [lone];
  for (let i = 0; i < queue.length; i++) {
    const sq = queue[i] as number;
    for (let df = -1; df <= 1; df++)
      for (let dr = -1; dr <= 1; dr++) {
        const f = (sq & 7) + df;
        const r = (sq >> 3) + dr;
        const next = r * 8 + f;
        if (f < 0 || f > 7 || r < 0 || r > 7 || seen.has(next) || wall.has(next) || next === ownKing) continue;
        seen.add(next);
        queue.push(next);
      }
  }
  const squares = [...seen].sort((a, b) => a - b).map((sq) => `${FILES[sq & 7]}${(sq >> 3) + 1}`);
  return { squares, size: squares.length };
}
