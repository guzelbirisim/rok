import type { Color } from '@chessdc/shared';

const PIECES = [
  { letter: 'q', name: 'queen', value: 9 },
  { letter: 'r', name: 'rook', value: 5 },
  { letter: 'b', name: 'bishop', value: 3 },
  { letter: 'n', name: 'knight', value: 3 },
  { letter: 'p', name: 'pawn', value: 1 },
] as const;

/** Per piece type (q, r, b, n, p): how many more `color` has than the opponent. */
function pieceSurplus(fen: string, color: Color): Map<string, number> {
  const surplus = new Map<string, number>(PIECES.map((p) => [p.letter, 0]));
  for (const ch of fen.split(' ')[0] ?? '') {
    const letter = ch.toLowerCase();
    const count = surplus.get(letter);
    if (count === undefined) continue;
    const mine = (ch === letter) === (color === 'black');
    surplus.set(letter, count + (mine ? 1 : -1));
  }
  return surplus;
}

function pointsOf(surplus: Map<string, number>): number {
  return PIECES.reduce((sum, p) => sum + p.value * surplus.get(p.letter)!, 0);
}

/** Material lead of `color` in pawn units (queen 9, rook 5, bishop and knight 3). */
export function materialEdge(fen: string, color: Color): number {
  return pointsOf(pieceSurplus(fen, color));
}

/** "a rook", "a knight and 2 pawns"; null when it would take more than two piece types. */
function describe(surplus: Map<string, number>, sign: 1 | -1): string | null {
  const kinds = PIECES.filter((p) => sign * surplus.get(p.letter)! > 0);
  if (kinds.length > 2) return null;
  return kinds
    .map((p) => {
      const n = sign * surplus.get(p.letter)!;
      return n === 1 ? `a ${p.name}` : `${n} ${p.name}s`;
    })
    .join(' and ');
}

/** "Up a rook", "Up a knight and 2 pawns", "Up a rook for a pawn", or "Up 7 points" when it gets complicated. */
export function materialEdgeText(fen: string, color: Color): string {
  const surplus = pieceSurplus(fen, color);
  const points = pointsOf(surplus);
  const unit = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
  if (points === 0) return 'Even material';
  if (points < 0) return `Down ${unit(-points)}`;
  const extra = describe(surplus, 1);
  const missing = describe(surplus, -1);
  if (extra === null || missing === null) return `Up ${unit(points)}`;
  return missing ? `Up ${extra} for ${missing}` : `Up ${extra}`;
}
