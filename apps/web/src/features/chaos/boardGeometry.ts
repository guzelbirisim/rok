/** A board vector: x along files, y along ranks. */
export type Vec = readonly [number, number];

export interface BoardSize {
  width: number;
  height: number;
}

export interface Cell {
  /** 0 is the top row on screen. */
  row: number;
  /** 0 is the left column on screen. */
  col: number;
}

/**
 * Where `square` (rank * width + file, a1 = 0) is drawn when the army moving `forward` sits at the
 * bottom. The board turns around its middle so `forward` points up and the army's right hand points
 * right: White sees a1 bottom left, Black sees h8 bottom left, cross armies are quarter turns.
 */
export function displayCell({ width, height }: BoardSize, square: number, [fx, fy]: Vec): Cell {
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const dx = (square % width) - cx;
  const dy = Math.floor(square / width) - cy;
  // Screen right is `forward` turned a quarter clockwise.
  const x = dx * fy - dy * fx;
  const up = dx * fx + dy * fy;
  return { row: Math.round(cy - up), col: Math.round(cx + x) };
}

/** The square drawn at `cell`; the inverse of `displayCell`. */
export function squareAtCell({ width, height }: BoardSize, { row, col }: Cell, [fx, fy]: Vec): number {
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const x = col - cx;
  const up = cy - row;
  // Undo the quarter turns: d = x * right + up * forward, with right = (fy, -fx).
  const dx = x * fy + up * fx;
  const dy = -x * fx + up * fy;
  return Math.round(dy + cy) * width + Math.round(dx + cx);
}

/** Dark squares are checkered from a1 (dark), on both boards. */
export const isDarkSquare = (width: number, square: number): boolean => ((square % width) + Math.floor(square / width)) % 2 === 0;

const FILES = 'abcdefghijklmn';

/** Coordinates along the bezel of an 8x8 board for the army at the bottom: files left to right, ranks top to bottom. */
export function bezelLabels(forward: Vec): { files: string[]; ranks: string[] } {
  const size = { width: 8, height: 8 };
  const files: string[] = [];
  const ranks: string[] = [];
  for (let i = 0; i < 8; i++) {
    const bottom = squareAtCell(size, { row: 7, col: i }, forward);
    const left = squareAtCell(size, { row: i, col: 0 }, forward);
    files.push(FILES[bottom % 8]!);
    ranks.push(String(Math.floor(left / 8) + 1));
  }
  return { files, ranks };
}
