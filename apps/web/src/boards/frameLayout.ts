/** Narrowest useful info column next to the board in picture-in-picture. */
export const COMPACT_INFO_MIN = 150;
/** Smallest board worth drawing. */
export const MIN_BOARD = 120;

/**
 * Board edge for a box of `width` x `height`. Compact frames put the info column beside the board,
 * so it keeps at least COMPACT_INFO_MIN of the width; otherwise the board is the box's short side.
 */
export function boardSizeFor(width: number, height: number, compact: boolean): number {
  const available = compact ? Math.min(height, width - COMPACT_INFO_MIN) : Math.min(width, height);
  return Math.max(MIN_BOARD, Math.floor(available));
}

/** Height left for the board in a column of `total` that also stacks `rows` (each followed by a `gap`). */
export function heightLeft(total: number, rows: readonly number[], gap: number): number {
  return total - rows.reduce((sum, row) => sum + row + gap, 0);
}
