/**
 * Board shapes and army frames for Chaos.
 *
 * Squares are numbers `rank * width + file`, both 0-based from the bottom-left corner, so a1 is 0 on
 * every board. Unplayable squares (the cut corners of the cross) exist in the numbering but never
 * hold a piece and never count as on the board.
 */

/** `8x8`: the duel board. `cross`: the 4 Player Chess board, 14x14 without its 3x3 corners. */
export type BoardShape = '8x8' | 'cross';

export interface Geometry {
  readonly shape: BoardShape;
  readonly width: number;
  readonly height: number;
  /** `playable[square]` is false for the cut corners of the cross. */
  readonly playable: readonly boolean[];
  /** Every playable square, bottom-left to top-right. */
  readonly squares: readonly number[];
  /** Relative depth where pawns and draughts men promote: the last rank on 8x8, the middle on the cross. */
  readonly promotionDepth: number;
  /** King of the Hill squares (d4, e4, d5, e5 on 8x8). */
  readonly hill: readonly number[];
}

const FILES = 'abcdefghijklmn';

function makeGeometry(shape: BoardShape, width: number, height: number, isPlayable: (file: number, rank: number) => boolean): Geometry {
  const playable = Array.from({ length: width * height }, (_, square) => isPlayable(square % width, Math.floor(square / width)));
  const squares = playable.flatMap((ok, square) => (ok ? [square] : []));
  const hill = shape === '8x8' ? [27, 28, 35, 36] : [];
  return { shape, width, height, playable, squares, promotionDepth: 7, hill };
}

export const BOARD_8: Geometry = makeGeometry('8x8', 8, 8, () => true);
export const BOARD_CROSS: Geometry = makeGeometry('cross', 14, 14, (file, rank) => !((file < 3 || file > 10) && (rank < 3 || rank > 10)));

export const geometryOf = (shape: BoardShape): Geometry => (shape === '8x8' ? BOARD_8 : BOARD_CROSS);

export const fileOf = (geo: Geometry, square: number): number => square % geo.width;
export const rankOf = (geo: Geometry, square: number): number => Math.floor(square / geo.width);

/** The square (dx, dy) away from `square`, or -1 when that is off the board or in a cut corner. */
export function step(geo: Geometry, square: number, dx: number, dy: number): number {
  const file = (square % geo.width) + dx;
  const rank = Math.floor(square / geo.width) + dy;
  if (file < 0 || file >= geo.width || rank < 0 || rank >= geo.height) return -1;
  const to = rank * geo.width + file;
  return geo.playable[to] ? to : -1;
}

/**
 * Like `step`, but leaving the board along this line comes back in from the far end, the way
 * the Mole tunnels under the board. Every line of both boards is one unbroken run of playable squares.
 */
export function wrapStep(geo: Geometry, square: number, dx: number, dy: number): number {
  const to = step(geo, square, dx, dy);
  if (to !== -1) return to;
  let far = square;
  for (let back = step(geo, far, -dx, -dy); back !== -1; back = step(geo, far, -dx, -dy)) far = back;
  return far;
}

export function squareName(geo: Geometry, square: number): string {
  return `${FILES[fileOf(geo, square)]}${rankOf(geo, square) + 1}`;
}

/** Parses `e4` or `k12`; null when the name is malformed or not a playable square. */
export function parseSquare(geo: Geometry, name: string): number | null {
  const match = /^([a-n])(1[0-4]|[1-9])$/.exec(name);
  if (!match) return null;
  const file = FILES.indexOf(match[1]!);
  const rank = Number(match[2]) - 1;
  if (file >= geo.width || rank >= geo.height) return null;
  const square = rank * geo.width + file;
  return geo.playable[square] ? square : null;
}

/** Duel armies are `white` and `black`; free-for-all seats are `red`, `blue`, `yellow`, `green` (clockwise). */
export const ARMY_IDS = ['white', 'black', 'red', 'blue', 'yellow', 'green'] as const;
export type ArmyId = (typeof ARMY_IDS)[number];

export const DUEL_ARMIES: readonly ArmyId[] = ['white', 'black'];
/** Clockwise from the bottom, which is also the turn order. */
export const FFA_ARMIES: readonly ArmyId[] = ['red', 'blue', 'yellow', 'green'];

export type Vec = readonly [number, number];

/**
 * How an army sees the board. `lane` counts squares to the right along its back rank (0..7) and
 * `depth` counts ranks forward from it (0 is the back rank, 1 the pawn rank). White and Black mirror
 * each other (same files, like chess); the four cross armies are rotations of each other.
 */
export interface ArmyFrame {
  readonly id: ArmyId;
  readonly shape: BoardShape;
  readonly forward: Vec;
  readonly right: Vec;
  /** The square at lane 0, depth 0. */
  readonly origin: number;
}

const FRAMES: Readonly<Record<ArmyId, ArmyFrame>> = {
  white: { id: 'white', shape: '8x8', forward: [0, 1], right: [1, 0], origin: 0 },
  black: { id: 'black', shape: '8x8', forward: [0, -1], right: [1, 0], origin: 56 },
  red: { id: 'red', shape: 'cross', forward: [0, 1], right: [1, 0], origin: 3 },
  blue: { id: 'blue', shape: 'cross', forward: [1, 0], right: [0, -1], origin: 10 * 14 },
  yellow: { id: 'yellow', shape: 'cross', forward: [0, -1], right: [-1, 0], origin: 13 * 14 + 10 },
  green: { id: 'green', shape: 'cross', forward: [-1, 0], right: [0, 1], origin: 3 * 14 + 13 },
};

export const frameOf = (army: ArmyId): ArmyFrame => FRAMES[army];

/** The square at (lane, depth) in the army's own coordinates, or -1 when that is not playable. */
export function squareAt(army: ArmyId, lane: number, depth: number): number {
  const frame = FRAMES[army];
  const geo = geometryOf(frame.shape);
  const file = (frame.origin % geo.width) + lane * frame.right[0] + depth * frame.forward[0];
  const rank = Math.floor(frame.origin / geo.width) + lane * frame.right[1] + depth * frame.forward[1];
  if (file < 0 || file >= geo.width || rank < 0 || rank >= geo.height) return -1;
  const square = rank * geo.width + file;
  return geo.playable[square] ? square : -1;
}

/** Ranks forward from the army's back rank (can be negative or past 7 on the cross). */
export function depthOf(army: ArmyId, square: number): number {
  const frame = FRAMES[army];
  const width = geometryOf(frame.shape).width;
  const dx = (square % width) - (frame.origin % width);
  const dy = Math.floor(square / width) - Math.floor(frame.origin / width);
  return dx * frame.forward[0] + dy * frame.forward[1];
}

/** Squares to the right of the army's lane 0. */
export function laneOf(army: ArmyId, square: number): number {
  const frame = FRAMES[army];
  const width = geometryOf(frame.shape).width;
  const dx = (square % width) - (frame.origin % width);
  const dy = Math.floor(square / width) - Math.floor(frame.origin / width);
  return dx * frame.right[0] + dy * frame.right[1];
}

/** Turns an army-relative vector (x to its right, y forward) into a board vector. */
export function absolute(army: ArmyId, [x, y]: Vec): Vec {
  const { forward, right } = FRAMES[army];
  return [x * right[0] + y * forward[0], x * right[1] + y * forward[1]];
}
