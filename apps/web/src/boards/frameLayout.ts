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

/** Rail pieces are about 60% of a square: big enough to read at a glance, small enough that the board barely pays for them. */
export const RAIL_PIECE = { ratio: 0.6, min: 24, max: 32 } as const;
/** Room around a rail piece for its tilt and shadow. */
export const RAIL_PAD = 4;
/** Space between a rail and the board. */
export const RAIL_GAP = 4;
/**
 * Rails above and below the board live in the height the board can't use (phones): they slim down to fit it,
 * to `min` px pieces at most, with less room around them. Only below that does the board give up any height.
 */
export const SLIM_RAIL = { min: 16, pad: 2, gap: 2 } as const;

/** Size of a captured piece in the rails beside a board `board` px wide. */
export function railPiece(board: number): number {
  return Math.min(RAIL_PIECE.max, Math.max(RAIL_PIECE.min, Math.round((board / 8) * RAIL_PIECE.ratio)));
}

/**
 * 'side': rails along the board's left and right edges (wide screens with room to spare sideways).
 * 'end': slim rails above and below it, between the board and the player rows (phones).
 */
export type RailAxis = 'side' | 'end';

export interface RailFit {
  size: number;
  axis: RailAxis;
  /** Piece size in px. */
  piece: number;
  /** Room around each piece across the rail: the rail is `piece + pad` thick. */
  pad: number;
  /** Space between each rail and the board. */
  gap: number;
}

/** Largest board edge up to `limit` that still leaves room for both side rails in `room` across. */
function largestWithRails(limit: number, room: number): number {
  // A board plus its rails only grows with the board, so a binary search finds the edge.
  let lo = 0;
  let hi = Math.max(0, Math.floor(limit));
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (mid + 2 * (railPiece(mid) + RAIL_PAD + RAIL_GAP) <= room) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * The board and its two capture rails in a box of `width` x `height`. Side rails keep their full size and go
 * where the box has room sideways; above and below, slim rails take only the height the board leaves over.
 * Whichever keeps the board bigger wins (sides on a tie, for their bigger pieces), so at usual screen sizes
 * the board is as big as it would be without rails. `overhang` is how far side rails may reach out of the
 * box on each side (into the gap between columns).
 */
export function fitBoardWithRails(width: number, height: number, overhang = 0): RailFit {
  const side = largestWithRails(height, width + 2 * overhang);
  const slim = SLIM_RAIL.pad + SLIM_RAIL.gap;
  const end = Math.floor(Math.min(width, height - 2 * (SLIM_RAIL.min + slim)));
  if (side >= end) {
    const size = Math.max(MIN_BOARD, side);
    return { size, axis: 'side', piece: railPiece(size), pad: RAIL_PAD, gap: RAIL_GAP };
  }
  const size = Math.max(MIN_BOARD, end);
  // The spare height, split between both rails, up to the size side rails would have.
  const piece = Math.max(SLIM_RAIL.min, Math.min(railPiece(size), Math.floor((height - size) / 2) - slim));
  return { size, axis: 'end', piece, pad: SLIM_RAIL.pad, gap: SLIM_RAIL.gap };
}

/** How far the board and its rails reach across: side rails add to the board's width, end rails don't. */
export function railsAcross(fit: RailFit): number {
  return fit.axis === 'side' ? fit.size + 2 * (fit.piece + fit.pad + fit.gap) : fit.size;
}

export interface RailSpacing {
  /** How much of a piece shows before the next one of its kind covers the rest. */
  step: number;
  /** Space between kinds of pieces. */
  gap: number;
}

/**
 * How a rail `length` px long lays out `groups` (pieces per kind, pawns first) of `piece` px pieces plus
 * an `end` px item (the lead chip): pieces of a kind overlap, and squeeze closer when the rail fills up.
 * Standing pieces stacked down a side rail hide more of each other than pieces side by side, so `vertical`
 * rails overlap them less.
 */
export function railSpacing(groups: readonly number[], length: number, piece: number, end = 0, vertical = false): RailSpacing {
  const kinds = groups.filter((n) => n > 0);
  const gap = Math.round(piece * 0.25);
  const natural = Math.round(piece * (vertical ? 0.8 : 0.6));
  const overlapping = kinds.reduce((sum, n) => sum + n - 1, 0);
  if (overlapping === 0) return { step: natural, gap };
  const fixed = kinds.length * piece + (kinds.length - 1) * gap + (end > 0 ? end + gap : 0);
  const fits = Math.floor((length - fixed) / overlapping);
  return { step: Math.max(Math.round(piece * 0.2), Math.min(natural, fits)), gap };
}
