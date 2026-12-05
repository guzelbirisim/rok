/**
 * Geometry of the chess.com 4 Player Chess board: 14x14 with the 3x3 corners cut away (160 squares).
 * Squares are numbers `rank * 14 + file`, file a..n left to right, rank 1..14 bottom to top, both 0-based.
 */

/** Armies in turn order (clockwise from the bottom). */
export const ARMIES = ['red', 'blue', 'yellow', 'green'] as const;
export type Army = (typeof ARMIES)[number];

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionType = 'q' | 'r' | 'b' | 'n';

export interface Piece {
  army: Army;
  type: PieceType;
  /** A promoted pawn; in free-for-all its queen is worth 1 point. */
  promoted?: true;
}

/** 196 cells; cut-away corners are always null. */
export type Board = (Piece | null)[];

/** active: playing. zombie: resigned or flagged, only the king is live and walks at random. out: eliminated. */
export type ArmyStatus = 'active' | 'zombie' | 'out';

export const SIZE = 14;
const FILES = 'abcdefghijklmn';

export const fileOf = (square: number): number => square % SIZE;
export const rankOf = (square: number): number => Math.floor(square / SIZE);

export function onBoard(file: number, rank: number): boolean {
  if (file < 0 || file >= SIZE || rank < 0 || rank >= SIZE) return false;
  return !((file < 3 || file > 10) && (rank < 3 || rank > 10));
}

/** The square `steps` away along (df, dr), or null when that leaves the board. */
export function offset(square: number, df: number, dr: number): number | null {
  const file = fileOf(square) + df;
  const rank = rankOf(square) + dr;
  return onBoard(file, rank) ? rank * SIZE + file : null;
}

export function squareName(square: number): string {
  return `${FILES[fileOf(square)]}${rankOf(square) + 1}`;
}

export function parseSquare(name: string): number | null {
  const match = /^([a-n])(1[0-4]|[1-9])$/.exec(name);
  if (!match) return null;
  const file = FILES.indexOf(match[1]!);
  const rank = Number(match[2]) - 1;
  return onBoard(file, rank) ? rank * SIZE + file : null;
}

/** Every playable square, bottom-left to top-right. */
export const SQUARES: readonly number[] = Array.from({ length: SIZE * SIZE }, (_, i) => i).filter((s) => onBoard(fileOf(s), rankOf(s)));

/** Direction each army's pawns walk, as (file, rank) steps. */
export const FORWARD: Readonly<Record<Army, readonly [number, number]>> = {
  red: [0, 1],
  blue: [1, 0],
  yellow: [0, -1],
  green: [-1, 0],
};

/** How far a square is from the army's own edge: 0 on its back rank, 1 on its pawn rank. */
export function relativeRank(army: Army, square: number): number {
  switch (army) {
    case 'red':
      return rankOf(square);
    case 'blue':
      return fileOf(square);
    case 'yellow':
      return SIZE - 1 - rankOf(square);
    case 'green':
      return SIZE - 1 - fileOf(square);
  }
}

/** The army sitting across the board: the partner in Teams. */
export function partnerOf(army: Army): Army {
  return ARMIES[(ARMIES.indexOf(army) + 2) % 4]!;
}

/** Back-rank pieces from the low-numbered end of each army's edge (file d or rank 4) upward. */
const BACK_RANKS: Readonly<Record<Army, readonly PieceType[]>> = {
  red: ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
  blue: ['r', 'n', 'b', 'k', 'q', 'b', 'n', 'r'],
  yellow: ['r', 'n', 'b', 'k', 'q', 'b', 'n', 'r'],
  green: ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
};

/** The square `i` (0..7) along the army's row at relative rank `rel`. */
function laneSquare(army: Army, rel: number, i: number): number {
  const lane = 3 + i;
  switch (army) {
    case 'red':
      return rel * SIZE + lane;
    case 'yellow':
      return (SIZE - 1 - rel) * SIZE + lane;
    case 'blue':
      return lane * SIZE + rel;
    case 'green':
      return lane * SIZE + (SIZE - 1 - rel);
  }
}

/** Where each army's king and rooks start; castling needs both still there. */
export const KING_START: Readonly<Record<Army, number>> = Object.fromEntries(
  ARMIES.map((army) => [army, laneSquare(army, 0, BACK_RANKS[army].indexOf('k'))]),
) as Record<Army, number>;

export const ROOK_STARTS: Readonly<Record<Army, readonly number[]>> = Object.fromEntries(
  ARMIES.map((army) => [army, [laneSquare(army, 0, 0), laneSquare(army, 0, 7)]]),
) as Record<Army, number[]>;

/** The starting position; `empty` armies (seats nobody took) get no pieces at all. */
export function startBoard(empty: readonly Army[] = []): Board {
  const board: Board = Array.from({ length: SIZE * SIZE }, () => null);
  for (const army of ARMIES) {
    if (empty.includes(army)) continue;
    BACK_RANKS[army].forEach((type, i) => {
      board[laneSquare(army, 0, i)] = { army, type };
      board[laneSquare(army, 1, i)] = { army, type: 'p' };
    });
  }
  return board;
}
