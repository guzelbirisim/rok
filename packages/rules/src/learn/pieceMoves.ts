/**
 * Squares one piece can reach in a single move on an otherwise empty board, for `collect` lesson steps
 * (chess.js needs both kings, so it can't play these). `blocked` squares can't be entered and stop slides.
 * Pawns are white and move forward only: one square, or two from the second rank.
 */
export type LonePiece = 'R' | 'B' | 'N' | 'Q' | 'K' | 'P';

const FILES = 'abcdefgh';
const ROOK = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const BISHOP = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
const KNIGHT = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;

function parse(square: string): [number, number] | null {
  const f = FILES.indexOf(square[0] ?? '');
  const r = Number(square.slice(1)) - 1;
  return square.length === 2 && f >= 0 && Number.isInteger(r) && r >= 0 && r < 8 ? [f, r] : null;
}

const name = (f: number, r: number) => `${FILES[f]}${r + 1}`;
const inside = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;

export function pieceMoves(piece: LonePiece, from: string, blocked: readonly string[] = []): string[] {
  const start = parse(from);
  if (!start) throw new Error(`Bad square ${from}`);
  const [f0, r0] = start;
  const stop = new Set(blocked);
  const out: string[] = [];
  const slide = (dirs: readonly (readonly [number, number])[]) => {
    for (const [df, dr] of dirs) {
      for (let f = f0 + df, r = r0 + dr; inside(f, r) && !stop.has(name(f, r)); f += df, r += dr) out.push(name(f, r));
    }
  };
  const step = (dirs: readonly (readonly [number, number])[]) => {
    for (const [df, dr] of dirs) {
      const f = f0 + df;
      const r = r0 + dr;
      if (inside(f, r) && !stop.has(name(f, r))) out.push(name(f, r));
    }
  };
  switch (piece) {
    case 'R':
      slide(ROOK);
      break;
    case 'B':
      slide(BISHOP);
      break;
    case 'Q':
      slide([...ROOK, ...BISHOP]);
      break;
    case 'N':
      step(KNIGHT);
      break;
    case 'K':
      step([...ROOK, ...BISHOP]);
      break;
    case 'P':
      if (inside(f0, r0 + 1) && !stop.has(name(f0, r0 + 1))) {
        out.push(name(f0, r0 + 1));
        if (r0 === 1 && !stop.has(name(f0, 3))) out.push(name(f0, 3));
      }
      break;
  }
  return out.sort();
}
