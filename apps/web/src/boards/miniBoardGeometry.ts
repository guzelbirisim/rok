/** Pure helpers for MiniBoard: no React, no chess library. */

export type MiniColor = 'white' | 'black';

/** A piece on the mini board: its cell (0-7, row 0 at the top) and react-chessboard style key, e.g. "wK". */
export interface MiniPiece {
  row: number;
  col: number;
  key: string;
}

const PIECE_LETTERS = 'kqrbnp';

/** Pieces of a FEN's placement field as drawn with `orientation` at the bottom. Bad input gives what parses. */
export function piecesOf(fen: string, orientation: MiniColor): MiniPiece[] {
  const placement = fen.split(' ', 1)[0] ?? '';
  const pieces: MiniPiece[] = [];
  const ranks = placement.split('/');
  for (let r = 0; r < 8 && r < ranks.length; r++) {
    let file = 0;
    for (const ch of ranks[r]!) {
      if (ch >= '1' && ch <= '8') {
        file += Number(ch);
        continue;
      }
      const lower = ch.toLowerCase();
      if (file < 8 && PIECE_LETTERS.includes(lower)) {
        const cell = cellOf(file, 7 - r, orientation);
        pieces.push({ ...cell, key: `${ch === lower ? 'b' : 'w'}${lower.toUpperCase()}` });
      }
      file++;
    }
  }
  return pieces;
}

/** Cell of file 0-7 (a-h) and rank 0-7 (1-8) with `orientation` at the bottom. */
function cellOf(file: number, rank: number, orientation: MiniColor): { row: number; col: number } {
  return orientation === 'white' ? { row: 7 - rank, col: file } : { row: rank, col: 7 - file };
}

/** Cell of a square name like "e4", or null for anything else (a drop's missing `from`). */
export function squareCell(square: string | null | undefined, orientation: MiniColor): { row: number; col: number } | null {
  if (!square || !/^[a-h][1-8]$/.test(square)) return null;
  return cellOf(square.charCodeAt(0) - 97, Number(square[1]) - 1, orientation);
}

/** Where the king of `color` stands, for the check glow. */
export function kingCell(pieces: readonly MiniPiece[], color: MiniColor): { row: number; col: number } | null {
  const key = color === 'white' ? 'wK' : 'bK';
  return pieces.find((p) => p.key === key) ?? null;
}

/** SVG path of the 32 dark squares on an 8x8 grid of unit cells (a1 is dark from either side). */
export const DARK_SQUARES_PATH = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)] as const)
  .filter(([col, row]) => (col + row) % 2 === 1)
  .map(([col, row]) => `M${col} ${row}h1v1h-1z`)
  .join('');
