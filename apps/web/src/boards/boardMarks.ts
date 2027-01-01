import type { Side } from '@rok/rules';

/** Teaching marks drawn over the squares by Board8 (Learn screens). */
export interface BoardMarks {
  /** Ringed squares. */
  circles?: readonly string[];
  /** Squares tinted lime (good) or pink (bad). */
  good?: readonly string[];
  bad?: readonly string[];
  /** A region outlined as one shape, like the squares a lone king can still reach. */
  box?: readonly string[];
}

const FILES = 'abcdefgh';

/** Top-left corner of `square` in an 8x8 grid seen from `orientation`'s side; null for bad squares. */
export function squareXY(square: string, orientation: Side): { x: number; y: number } | null {
  const f = FILES.indexOf(square[0] ?? '');
  const r = Number(square[1]) - 1;
  if (square.length !== 2 || f < 0 || !(r >= 0 && r < 8)) return null;
  return orientation === 'white' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
}

/** The square at a grid cell seen from `orientation`'s side; the inverse of `squareXY`. */
export function squareAtXY(x: number, y: number, orientation: Side): string {
  return orientation === 'white' ? `${FILES[x]}${8 - y}` : `${FILES[7 - x]}${y + 1}`;
}

/** Outline of a set of squares: the unit edges between a square in the set and one outside it (or the board edge). */
export function boxEdges(squares: readonly string[], orientation: Side): { x1: number; y1: number; x2: number; y2: number }[] {
  const cells = new Set<string>();
  for (const sq of squares) {
    const p = squareXY(sq, orientation);
    if (p) cells.add(`${p.x},${p.y}`);
  }
  const has = (x: number, y: number) => cells.has(`${x},${y}`);
  const edges: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (const cell of cells) {
    const [x, y] = cell.split(',').map(Number) as [number, number];
    if (!has(x, y - 1)) edges.push({ x1: x, y1: y, x2: x + 1, y2: y });
    if (!has(x, y + 1)) edges.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
    if (!has(x - 1, y)) edges.push({ x1: x, y1: y, x2: x, y2: y + 1 });
    if (!has(x + 1, y)) edges.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
  }
  return edges;
}

/** Every square name with its grid position, for coordinates drawn on the squares. */
export function allSquares(orientation: Side): { square: string; x: number; y: number }[] {
  const out: { square: string; x: number; y: number }[] = [];
  for (const f of FILES)
    for (let r = 1; r <= 8; r++) {
      const square = `${f}${r}`;
      const p = squareXY(square, orientation);
      if (p) out.push({ square, ...p });
    }
  return out;
}
