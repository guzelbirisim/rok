import type { Color } from '@rok/shared';

const PIECES = [
  { letter: 'q', value: 9 },
  { letter: 'r', value: 5 },
  { letter: 'b', value: 3 },
  { letter: 'n', value: 3 },
  { letter: 'p', value: 1 },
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
