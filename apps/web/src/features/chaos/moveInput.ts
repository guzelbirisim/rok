import type { BoardCell, ChaosMove, PieceKind, ViewMove } from '@rok/rules/chaos';

/** A piece picked up, plus the draughts jumps tapped so far in this turn. */
export interface Selection {
  from: number;
  path: number[];
}

/** A square the selection can go to. `stop` ends a draughts chain on the square it already reached. */
export interface Target {
  square: number;
  capture: boolean;
  stop?: boolean;
}

export type TapResult =
  | { kind: 'select'; selection: Selection }
  | { kind: 'clear' }
  | { kind: 'play'; move: ViewMove }
  | { kind: 'promote'; to: number; choices: ViewMove[] }
  /** A draughts jump with more jumps after it: show the next ones. */
  | { kind: 'continue'; selection: Selection };

/** Piece choices for a promotion, in picker order. */
export const PROMOTION_ORDER: readonly PieceKind[] = ['q', 'a', 'r', 'c', 'w', 'b', 'n', 'd', 'k'];

/**
 * Squares a player taps to make `move` (for a chain, its first jump). Castling takes the rook's square,
 * and also the king's landing square when no plain king move goes there (Chess960 can make them clash).
 */
function entries(move: ChaosMove, siblings: readonly ChaosMove[]): number[] {
  if (move.path) return [move.path[0]!];
  if (!move.castle) return [move.to];
  const clash = move.to === move.from || siblings.some((m) => !m.castle && m.from === move.from && m.to === move.to);
  return clash ? [move.castle.rook] : [move.castle.rook, move.to];
}

const startsWith = (path: readonly number[], prefix: readonly number[]) => prefix.every((sq, i) => path[i] === sq);

export const canPickUp = (moves: readonly ChaosMove[], square: number): boolean => moves.some((m) => m.from === square && !m.drop);

/** Dots for the selection: where it can go next, or how a draughts chain continues. */
export function targetsFor(moves: readonly ViewMove[], selection: Selection | null): Target[] {
  if (!selection) return [];
  const mine = moves.filter((m) => m.from === selection.from && !m.drop);
  const out = new Map<number, Target>();
  if (selection.path.length === 0) {
    for (const move of mine) {
      for (const square of entries(move, mine)) {
        const capture = !move.castle && (move.captures?.length ?? 0) > 0;
        const known = out.get(square);
        out.set(square, { square, capture: capture || (known?.capture ?? false) });
      }
    }
    return [...out.values()];
  }
  const depth = selection.path.length;
  for (const move of mine) {
    if (!move.path || move.path.length <= depth || !startsWith(move.path, selection.path)) continue;
    const square = move.path[depth]!;
    out.set(square, { square, capture: true });
  }
  const last = selection.path[depth - 1]!;
  if (mine.some((m) => m.path?.length === depth && startsWith(m.path, selection.path)))
    out.set(last, { square: last, capture: false, stop: true });
  return [...out.values()];
}

/** A draughts chain that reached `path`: play it if nothing follows, otherwise wait for the next tap. */
function chainStep(chains: ViewMove[], from: number, path: number[]): TapResult {
  const exact = chains.find((m) => m.path!.length === path.length);
  const longer = chains.some((m) => m.path!.length > path.length);
  if (longer) return { kind: 'continue', selection: { from, path } };
  return exact ? { kind: 'play', move: exact } : { kind: 'clear' };
}

/** What a tap (or a drag released) on `square` does, given the current selection. */
export function tap(moves: readonly ViewMove[], selection: Selection | null, square: number): TapResult {
  const pick = (): TapResult => (canPickUp(moves, square) ? { kind: 'select', selection: { from: square, path: [] } } : { kind: 'clear' });
  if (!selection) return pick();
  const mine = moves.filter((m) => m.from === selection.from && !m.drop);

  if (selection.path.length > 0) {
    const depth = selection.path.length;
    const last = selection.path[depth - 1]!;
    if (square === last) {
      const exact = mine.find((m) => m.path?.length === depth && startsWith(m.path, selection.path));
      return exact ? { kind: 'play', move: exact } : { kind: 'clear' };
    }
    const path = [...selection.path, square];
    const chains = mine.filter((m) => m.path && m.path.length >= path.length && startsWith(m.path, path));
    return chains.length > 0 ? chainStep(chains, selection.from, path) : pick();
  }

  if (square === selection.from && !mine.some((m) => entries(m, mine).includes(square))) return { kind: 'clear' };
  const candidates = mine.filter((m) => entries(m, mine).includes(square));
  if (candidates.length === 0) return pick();
  const chains = candidates.filter((m) => m.path);
  if (chains.length > 0) return chainStep(chains, selection.from, [square]);
  if (candidates.length > 1 && candidates.every((m) => m.promotion)) {
    const choices = [...candidates].sort((a, b) => PROMOTION_ORDER.indexOf(a.promotion!) - PROMOTION_ORDER.indexOf(b.promotion!));
    return { kind: 'promote', to: square, choices };
  }
  // Castling and a plain move can share the square only when the rook square was tapped: prefer castling there.
  return { kind: 'play', move: candidates.find((m) => m.castle && m.castle.rook === square) ?? candidates[0]! };
}

/**
 * The board as it will look after `move`, shown until the server answers. Explosions and other
 * variant effects wait for the server; this only moves, takes, castles, promotes and drops.
 */
export function applyLocally(cells: readonly BoardCell[], move: ChaosMove, army: BoardCellArmy): BoardCell[] {
  const next = [...cells];
  if (move.drop) {
    next[move.to] = { army, kind: move.drop };
    return next;
  }
  const piece = next[move.from];
  if (!piece || piece === 'fog') return next;
  for (const square of move.captures ?? []) next[square] = null;
  next[move.from] = null;
  if (move.castle) {
    const rook = next[move.castle.rook];
    next[move.castle.rook] = null;
    if (rook && rook !== 'fog') next[move.castle.rookTo] = rook;
  }
  next[move.to] = move.promotion ? { army: piece.army, kind: move.promotion, promoted: true } : piece;
  return next;
}

type BoardCellArmy = Exclude<BoardCell, null | 'fog'>['army'];
