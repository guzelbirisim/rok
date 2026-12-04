import {
  autoComplete,
  autoPlace,
  DRAFT_BUDGET,
  isPawnLike,
  type PieceKind,
  type Placed,
  type Purchase,
  purchaseCost,
  validatePurchase,
} from '@rok/rules/chaos';

/** One player's draft while they build it: what they bought and where it stands. */
export interface Draft {
  purchase: Purchase;
  /** Always holds exactly the king plus every bought piece. */
  placement: Placed[];
}

export interface Spot {
  lane: number;
  depth: number;
}

export const EMPTY_DRAFT: Draft = { purchase: {}, placement: [{ lane: 4, depth: 0, kind: 'k' }] };

export const pointsLeft = (purchase: Purchase): number => DRAFT_BUDGET - purchaseCost(purchase);

/** Whether one more `kind` fits the budget, the 15 squares and the pool. */
export const canBuy = (purchase: Purchase, kind: PieceKind, guests: boolean): boolean =>
  validatePurchase({ ...purchase, [kind]: (purchase[kind] ?? 0) + 1 }, guests) === null;

// Middle lanes first: new pieces land where they help most and the flanks stay open for rooks.
const LANES = [3, 4, 2, 5, 1, 6, 0, 7];

/** Buys one `kind` and puts it on a free square: pawns and draughts men in front, the rest behind. */
export function buy(draft: Draft, kind: PieceKind, guests: boolean): Draft {
  if (!canBuy(draft.purchase, kind, guests)) return draft;
  const taken = new Set(draft.placement.map((p) => `${p.lane},${p.depth}`));
  const depths = isPawnLike(kind) ? [1, 0] : [0, 1];
  const spot = depths.flatMap((depth) => LANES.map((lane) => ({ lane, depth }))).find((s) => !taken.has(`${s.lane},${s.depth}`));
  if (!spot) return draft;
  return {
    purchase: { ...draft.purchase, [kind]: (draft.purchase[kind] ?? 0) + 1 },
    placement: [...draft.placement, { ...spot, kind }],
  };
}

/** Sells one `kind`: the one bought last leaves the board. */
export function sell(draft: Draft, kind: PieceKind): Draft {
  const count = draft.purchase[kind] ?? 0;
  if (kind === 'k' || count === 0) return draft;
  const index = draft.placement.findLastIndex((p) => p.kind === kind);
  const purchase = { ...draft.purchase };
  if (count === 1) delete purchase[kind];
  else purchase[kind] = count - 1;
  return { purchase, placement: draft.placement.filter((_, i) => i !== index) };
}

/** Moves whatever stands on `from` to `to`, swapping with anything already there. */
export function swap(placement: readonly Placed[], from: Spot, to: Spot): Placed[] {
  const at = (s: Spot) => (p: Placed) => p.lane === s.lane && p.depth === s.depth;
  if (!placement.some(at(from)) || (from.lane === to.lane && from.depth === to.depth)) return [...placement];
  return placement.map((p) => (at(from)(p) ? { ...p, ...to } : at(to)(p) ? { ...p, ...from } : p));
}

/** The auto-place button: the engine's familiar setup for what was bought. */
export const arrange = (draft: Draft): Draft => ({ purchase: draft.purchase, placement: autoPlace(draft.purchase) });

/** "Fill the rest": spends what is left the way the timer would, keeping pieces that are already placed. */
export function fillUp(draft: Draft, guests: boolean): Draft {
  const full = autoComplete(draft.purchase);
  let next = draft;
  for (const [kind, n] of Object.entries(full) as [PieceKind, number][]) {
    for (let i = draft.purchase[kind] ?? 0; i < n; i++) next = buy(next, kind, guests);
  }
  return next;
}
