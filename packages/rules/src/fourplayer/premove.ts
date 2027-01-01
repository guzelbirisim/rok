import {
  type Army,
  type Board,
  FORWARD,
  fileOf,
  KING_START,
  offset,
  type Piece,
  parseSquare,
  ROOK_STARTS,
  rankOf,
  relativeRank,
  SQUARES,
  squareName,
} from './board';
import { PROMOTION_RANK } from './moves';

export interface PremoveTarget {
  from: string;
  to: string;
}

const KNIGHT_JUMPS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;
const ORTHOGONAL = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const DIAGONAL = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/**
 * The board as if `army`'s queued premoves had all been played, for showing them and picking the next one. Pawns
 * become queens and castling brings the rook along. One whose piece is gone is skipped.
 */
export function premovedBoard<P extends Piece>(
  board: readonly (P | null)[],
  army: Army,
  queue: readonly PremoveTarget[],
  variant: keyof typeof PROMOTION_RANK,
): (P | null)[] {
  const next = [...board];
  for (const premove of queue) {
    const from = parseSquare(premove.from);
    const to = parseSquare(premove.to);
    const piece = from === null ? null : next[from];
    if (from === null || to === null || piece?.army !== army) continue;
    next[from] = null;
    next[to] = piece.type === 'p' && relativeRank(army, to) === PROMOTION_RANK[variant] ? { ...piece, type: 'q' } : piece;
    const df = fileOf(to) - fileOf(from);
    const dr = rankOf(to) - rankOf(from);
    if (piece.type !== 'k' || Math.max(Math.abs(df), Math.abs(dr)) !== 2) continue;
    // Castling: the rook on that side lands on the square the king passed over.
    const rook = ROOK_STARTS[army].find(
      (r) => Math.sign(fileOf(r) - fileOf(from)) === df / 2 && Math.sign(rankOf(r) - rankOf(from)) === dr / 2,
    );
    const passed = offset(from, df / 2, dr / 2);
    if (rook === undefined || passed === null) continue;
    next[passed] = next[rook] ?? null;
    next[rook] = null;
  }
  return next;
}

/**
 * Where `army`'s pieces could be premoved while others are on turn, lichess-style: by how each piece moves,
 * ignoring whatever stands in the way (three other armies move first and may clear the path or bring a
 * piece to take). Moves stay on the cross-shaped board. Whether the move is legal is checked when it's played.
 */
export function premoveTargets(board: Board, army: Army): PremoveTarget[] {
  const targets: PremoveTarget[] = [];
  for (const from of SQUARES) {
    const piece = board[from];
    if (!piece || piece.army !== army) continue;
    const add = (to: number | null) => {
      if (to !== null) targets.push({ from: squareName(from), to: squareName(to) });
    };
    const slide = (lines: readonly (readonly [number, number])[]) => {
      for (const [df, dr] of lines) for (let s = offset(from, df, dr); s !== null; s = offset(s, df, dr)) add(s);
    };
    switch (piece.type) {
      case 'p': {
        const [fx, fr] = FORWARD[army];
        const one = offset(from, fx, fr);
        add(one);
        if (one !== null && relativeRank(army, from) === 1) add(offset(one, fx, fr));
        for (const side of [1, -1]) add(offset(from, fx + side * fr, fr + side * fx));
        break;
      }
      case 'n':
        for (const [df, dr] of KNIGHT_JUMPS) add(offset(from, df, dr));
        break;
      case 'b':
        slide(DIAGONAL);
        break;
      case 'r':
        slide(ORTHOGONAL);
        break;
      case 'q':
        slide([...ORTHOGONAL, ...DIAGONAL]);
        break;
      case 'k':
        for (const [df, dr] of [...ORTHOGONAL, ...DIAGONAL]) add(offset(from, df, dr));
        // Castling while king and rook are home; the real move checks the rights and the squares.
        if (from === KING_START[army]) {
          for (const rook of ROOK_STARTS[army]) {
            if (board[rook]?.type !== 'r' || board[rook]?.army !== army) continue;
            const df = Math.sign(fileOf(rook) - fileOf(from));
            const dr = Math.sign(rankOf(rook) - rankOf(from));
            add(offset(from, 2 * df, 2 * dr));
          }
        }
        break;
    }
  }
  return targets;
}

/**
 * The move to play for a premove `from`→`to` now that it's the player's turn, or null to drop it.
 * A pawn reaching the promotion row becomes a queen, the only choice in free-for-all.
 */
export function premoveToPlay(legalMoves: readonly string[], from: string, to: string): string | null {
  const plain = `${from}${to}`;
  if (legalMoves.includes(plain)) return plain;
  return legalMoves.includes(`${plain}q`) ? `${plain}q` : null;
}
