import type { BoardCell, Piece, PieceKind, PieceOwner } from '@rok/rules/chaos';
import type { CosmeticId, EffectsPackId, FourArmy, FourPiece, FourPieceType } from '@rok/shared';

/**
 * Whether a board plays an effects pack: only one the viewer has equipped on this device and their account owns
 * (`owned` from `cosmetics.mine`, null when signed out or not loaded). Every pack is paid, so signed out it never plays.
 */
export function effectsPackOn(equipped: EffectsPackId | null, owned: readonly CosmeticId[] | null): boolean {
  return equipped !== null && !!owned?.includes(equipped);
}

/**
 * How big a capture goes off, by what was taken: a pawn pops like a little TNT puff, a knight or
 * bishop goes bang, a rook lands a heavy hit and a queen (or anything bigger) calls an orbital strike.
 * Each tier is also the name of its sound.
 */
export type CaptureTier = 'puff' | 'blast' | 'crash' | 'orbital';

const TIERS: readonly CaptureTier[] = ['puff', 'blast', 'crash', 'orbital'];

/** The tier for a piece worth `value` pawns. Kings are worth 0 in the tables but taking one is the biggest hit there is. */
export function tierOfValue(value: number, king = false): CaptureTier {
  if (king || value >= 7) return 'orbital';
  if (value >= 5) return 'crash';
  if (value >= 2) return 'blast';
  return 'puff';
}

const STANDARD_VALUES: Readonly<Record<FourPieceType, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** The tier for a standard piece letter (p, n, b, r, q, k). */
export function pieceTier(type: FourPieceType): CaptureTier {
  return tierOfValue(STANDARD_VALUES[type], type === 'k');
}

export function biggerTier(a: CaptureTier, b: CaptureTier): CaptureTier {
  return TIERS.indexOf(a) >= TIERS.indexOf(b) ? a : b;
}

/** One capture to show: where the taken piece stood and how big it goes off. */
export interface Blast<S> {
  square: S;
  tier: CaptureTier;
}

/** A pawn that just promoted: the new piece arcs in onto `square` while the pawn from `from` fades there. */
export interface Promotion<S, P> {
  square: S;
  from: S;
  piece: P;
}

export interface BoardChange<S, P> {
  blasts: Blast<S>[];
  /** Atomic: the capture blew up everything around it, shown as one big 3x3 blast on the first square. */
  atomic: boolean;
  promotion: Promotion<S, P> | null;
  /** The capture already made its sound (our own move, shown before the server added the explosion). */
  quiet?: boolean;
}

const isPiece = (cell: BoardCell | undefined): cell is Piece => !!cell && cell !== 'fog';

/** Most pieces one Chaos move can take (an Atomic blast: the square and its 8 neighbours); more means a jump, not a move. */
const MAX_TAKEN = 9;

/** A Chaos move's captures and promotion, by square number. */
export type ChaosChange = BoardChange<number, { kind: PieceKind; owner: PieceOwner }>;
/** A 4 Player Chess move's capture and promotion, by square name. */
export type FourChange = BoardChange<string, { type: FourPieceType; army: FourArmy }>;

/**
 * What one Chaos move did, from the board before and after it and the move's squares: the enemy pieces it
 * took (a Draughts chain takes several, an Atomic capture blows up its neighbours too) and a promotion.
 * Null when the two boards aren't that one move apart (a jump through a replay, a drop, a fresh load), so
 * those stay quiet. `values` gives each kind's worth for its tier.
 */
export function chaosChange(
  before: readonly BoardCell[],
  after: readonly BoardCell[],
  move: { from: number | null; to: number | null },
  values: (kind: PieceKind) => number,
): ChaosChange | null {
  const { from, to } = move;
  if (from === null || to === null || from === to) return null;
  const was = before[from];
  const landed = after[to];
  // Our own Atomic capture: the board showed the plain capture at once, and the server's answer adds the explosion
  // (the capturing piece is gone from the square it had already landed on).
  const late = was === null && isPiece(before[to]) && landed === null && after[from] === null;
  // A move out of the fog shows only where it lands.
  const mover = late ? before[to] : isPiece(was) ? was : was === 'fog' && isPiece(landed) ? landed : null;
  if (!isPiece(mover) || isPiece(after[from])) return null;
  const taken: Blast<number>[] = [];
  for (let square = 0; square < before.length; square++) {
    const cell = before[square];
    const now = after[square];
    if (square === from || !isPiece(cell) || cell.army === mover.army || now === 'fog') continue;
    // Still there, or turned to a grey stone because its army just got knocked out.
    if (isPiece(now) && now.kind === cell.kind && (now.army === cell.army || now.army === 'grey')) continue;
    // A piece of the mover's army landing there took it; anything else on the square is a different position.
    if (isPiece(now) && !(square === to && now.army === mover.army)) return null;
    taken.push({ square, tier: tierOfValue(values(cell.kind), cell.kind === 'k') });
  }
  if (taken.length > MAX_TAKEN) return null;
  const atomic = !isPiece(landed) && (taken.length > 0 || late);
  if (!atomic && !(isPiece(landed) && landed.army === mover.army)) return null;
  if (atomic) {
    // One blast at the capture square: as big as the biggest piece it got, never smaller than a heavy hit.
    const tier = taken.reduce<CaptureTier>((t, b) => biggerTier(t, b.tier), 'crash');
    return { blasts: [{ square: to, tier }], atomic, promotion: null, quiet: late };
  }
  const promoted = isPiece(landed) && (mover.kind === 'p' || mover.kind === 'm') && landed.kind !== mover.kind;
  return {
    blasts: taken,
    atomic,
    promotion: promoted && isPiece(landed) ? { square: to, from, piece: { kind: landed.kind, owner: landed.army } } : null,
  };
}

/**
 * What one 4 Player Chess move did: the piece it took and a promotion. Null when the two positions
 * aren't that one move apart (a step back or a jump in a replay, a reload, our own move confirmed).
 */
export function fourChange(
  before: readonly FourPiece[],
  after: readonly FourPiece[],
  move: { from: string; to: string },
): FourChange | null {
  const at = (pieces: readonly FourPiece[], square: string) => pieces.find((p) => p.square === square);
  const mover = at(before, move.from);
  const landed = at(after, move.to);
  if (!mover || at(after, move.from) || !landed || landed.army !== mover.army) return null;
  const taken = at(before, move.to);
  const promoted = mover.type === 'p' && landed.type !== 'p';
  return {
    blasts: taken && taken.army !== mover.army ? [{ square: move.to, tier: pieceTier(taken.type) }] : [],
    atomic: false,
    promotion: promoted ? { square: move.to, from: move.from, piece: { type: landed.type, army: landed.army } } : null,
  };
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where a promoted piece that wasn't on a capture rail comes from: just off the board's nearer side,
 * level with its square, a bit smaller than a square, so it arcs in from beside the board.
 */
export function promotionStart(square: Box, board: Box): Box {
  const size = square.width * 0.6;
  const center = square.left + square.width / 2;
  const left =
    center < board.left + board.width / 2 ? board.left - square.width * 0.4 - size : board.left + board.width + square.width * 0.4;
  return { left, top: square.top + (square.height - size) / 2, width: size, height: size };
}
