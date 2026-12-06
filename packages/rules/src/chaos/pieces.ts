import type { ArmyId, Vec } from './geometry';

/**
 * Piece kinds. Standard: pawn, knight, bishop, rook, queen, king. Guests: `a` Amazon, `c` Cannon,
 * `w` Mole (it wraps), `m` Draughts man, `d` Draughts king.
 * Kinds and letters are stored in games, FENs and notation, so they never change: `w`/`W` stays
 * the Mole's internal id although players know it only by its name.
 */
export const PIECE_KINDS = ['p', 'n', 'b', 'r', 'q', 'k', 'a', 'c', 'w', 'm', 'd'] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];

export const GUEST_KINDS = ['a', 'c', 'w', 'm', 'd'] as const;
export type GuestKind = (typeof GUEST_KINDS)[number];

/** `grey` marks stones: pieces of a knocked-out free-for-all army. They block, can be captured and never move. */
export type PieceOwner = ArmyId | 'grey';

export interface Piece {
  army: PieceOwner;
  kind: PieceKind;
  /** Came from a promotion; Crazyhouse pockets it as the piece it was promoted from. */
  promoted?: true;
}

/**
 * How a piece moves, with vectors relative to its army: x to the army's right, y forward.
 * - `leap`: one jump to each vector's square (knight, king).
 * - `ride`: slides along each vector until blocked (bishop, rook). `wrap` rides come back in from
 *   the far edge (the Mole's sideways moves).
 * - `hop`: slides quietly like a rider and captures only by jumping exactly one piece of any color
 *   (Cannon).
 * - `pawn`: pushes, double steps, diagonal captures, en passant and promotion.
 * - `draughts`: quiet steps along `steps`, captures by jumping an adjacent enemy diagonally onto the
 *   empty square behind it, optionally chaining more jumps in the same turn.
 */
export type Movement =
  | { readonly type: 'leap'; readonly vectors: readonly Vec[] }
  | { readonly type: 'ride'; readonly vectors: readonly Vec[]; readonly wrap?: true }
  | { readonly type: 'hop'; readonly vectors: readonly Vec[] }
  | { readonly type: 'pawn' }
  | { readonly type: 'draughts'; readonly steps: readonly Vec[] };

export interface PieceDef {
  readonly kind: PieceKind;
  /** Upper-case letter used in notation and FEN. */
  readonly letter: string;
  readonly name: string;
  /** Draft price; the king is free. */
  readonly value: number;
  readonly guest: boolean;
  readonly movement: readonly Movement[];
}

const ORTHOGONAL: readonly Vec[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIAGONAL: readonly Vec[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const KNIGHT: readonly Vec[] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];
const ALL: readonly Vec[] = [...ORTHOGONAL, ...DIAGONAL];

export const PIECES: Readonly<Record<PieceKind, PieceDef>> = {
  p: { kind: 'p', letter: 'P', name: 'Pawn', value: 1, guest: false, movement: [{ type: 'pawn' }] },
  n: { kind: 'n', letter: 'N', name: 'Knight', value: 3, guest: false, movement: [{ type: 'leap', vectors: KNIGHT }] },
  b: { kind: 'b', letter: 'B', name: 'Bishop', value: 3, guest: false, movement: [{ type: 'ride', vectors: DIAGONAL }] },
  r: { kind: 'r', letter: 'R', name: 'Rook', value: 5, guest: false, movement: [{ type: 'ride', vectors: ORTHOGONAL }] },
  q: { kind: 'q', letter: 'Q', name: 'Queen', value: 9, guest: false, movement: [{ type: 'ride', vectors: ALL }] },
  k: { kind: 'k', letter: 'K', name: 'King', value: 0, guest: false, movement: [{ type: 'leap', vectors: ALL }] },
  a: {
    kind: 'a',
    letter: 'A',
    name: 'Amazon',
    value: 12,
    guest: true,
    movement: [
      { type: 'ride', vectors: ALL },
      { type: 'leap', vectors: KNIGHT },
    ],
  },
  c: { kind: 'c', letter: 'C', name: 'Cannon', value: 5, guest: true, movement: [{ type: 'hop', vectors: ORTHOGONAL }] },
  w: {
    kind: 'w',
    letter: 'W',
    name: 'Mole',
    value: 5,
    guest: true,
    movement: [
      {
        type: 'ride',
        vectors: [
          [0, 1],
          [0, -1],
        ],
      },
      {
        type: 'ride',
        vectors: [
          [1, 0],
          [-1, 0],
        ],
        wrap: true,
      },
    ],
  },
  m: {
    kind: 'm',
    letter: 'M',
    name: 'Draughts man',
    value: 2,
    guest: true,
    movement: [
      {
        type: 'draughts',
        steps: [
          [1, 1],
          [-1, 1],
        ],
      },
    ],
  },
  d: { kind: 'd', letter: 'D', name: 'Draughts king', value: 4, guest: true, movement: [{ type: 'draughts', steps: DIAGONAL }] },
};

export const DRAUGHTS_JUMPS: readonly Vec[] = DIAGONAL;

export const kindOfLetter = (letter: string): PieceKind | null =>
  PIECE_KINDS.find((kind) => PIECES[kind].letter === letter.toUpperCase()) ?? null;

/** What a captured piece turns into in a Crazyhouse pocket: promoted pieces go back to what they were. */
export const pocketKind = (piece: Piece): PieceKind => (piece.promoted ? (piece.kind === 'd' ? 'm' : 'p') : piece.kind);

/** Pawns and draughts men: they can't be dropped on the back rank or the promotion rank. */
export const isPawnLike = (kind: PieceKind): boolean => kind === 'p' || kind === 'm';
