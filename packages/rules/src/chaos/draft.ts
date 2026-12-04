import { GUEST_KINDS, PIECES, type PieceKind } from './pieces';
import type { Placed } from './position';

/** Points each side spends; the standard army costs exactly this much. */
export const DRAFT_BUDGET = 39;
export const DRAFT_SECONDS = 60;
/** Two ranks of eight squares, one of them for the free king. */
export const DRAFT_MAX_PIECES = 15;

/** Pieces bought in a draft, by kind. The king is free and never listed. */
export type Purchase = Partial<Record<PieceKind, number>>;

/** Kinds on sale: Q R B N P, plus the guests when the Guests mutator is on. */
export const draftPool = (guests: boolean): PieceKind[] => ['q', 'r', 'b', 'n', 'p', ...(guests ? GUEST_KINDS : [])];

export const purchaseCost = (purchase: Purchase): number =>
  Object.entries(purchase).reduce((sum, [kind, n]) => sum + PIECES[kind as PieceKind].value * (n ?? 0), 0);

export const purchaseCount = (purchase: Purchase): number => Object.values(purchase).reduce((sum, n) => sum + (n ?? 0), 0);

/** A friendly reason the purchase is not allowed, or null. */
export function validatePurchase(purchase: Purchase, guests: boolean): string | null {
  const pool = draftPool(guests);
  for (const [kind, n] of Object.entries(purchase)) {
    if (!pool.includes(kind as PieceKind)) return kind === 'k' ? 'Your king is free and already in.' : 'That piece is not for sale here.';
    if (!Number.isInteger(n) || n! < 0) return 'Counts must be whole numbers.';
  }
  if (purchaseCost(purchase) > DRAFT_BUDGET) return `That costs more than ${DRAFT_BUDGET} points.`;
  if (purchaseCount(purchase) > DRAFT_MAX_PIECES) return `Only ${DRAFT_MAX_PIECES} pieces fit next to your king.`;
  return null;
}

const STANDARD_ARMY: readonly PieceKind[] = ['q', 'r', 'r', 'b', 'b', 'n', 'n', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'];

/**
 * Spends what is left when the draft clock runs out: tops the army up toward the standard set
 * (Q, R, R, B, B, N, N, then pawns) as far as points and squares allow. An empty draft becomes the
 * standard army. Expects a valid purchase.
 */
export function autoComplete(purchase: Purchase): Purchase {
  const result: Purchase = { ...purchase };
  let budget = DRAFT_BUDGET - purchaseCost(purchase);
  let slots = DRAFT_MAX_PIECES - purchaseCount(purchase);
  const owned: Purchase = { ...purchase };
  for (const kind of STANDARD_ARMY) {
    if ((owned[kind] ?? 0) > 0) {
      owned[kind]!--;
      continue;
    }
    const price = PIECES[kind].value;
    if (price > budget || slots === 0) continue;
    result[kind] = (result[kind] ?? 0) + 1;
    budget -= price;
    slots--;
  }
  while (budget > 0 && slots > 0) {
    result.p = (result.p ?? 0) + 1;
    budget--;
    slots--;
  }
  return result;
}

const FRONT_ORDER = [3, 4, 2, 5, 1, 6, 0, 7];
const BACK_PREFERENCE: Readonly<Record<PieceKind, readonly number[]>> = {
  r: [0, 7, 1, 6, 2, 5, 3],
  c: [0, 7, 1, 6, 2, 5, 3],
  w: [0, 7, 1, 6, 2, 5, 3],
  q: [3, 5, 2, 6, 1, 7, 0],
  a: [3, 5, 2, 6, 1, 7, 0],
  b: [2, 5, 1, 6, 3, 0, 7],
  d: [2, 5, 1, 6, 3, 0, 7],
  n: [1, 6, 2, 5, 0, 7, 3],
  p: FRONT_ORDER,
  m: FRONT_ORDER,
  k: [4],
};

const expand = (purchase: Purchase): PieceKind[] =>
  Object.entries(purchase).flatMap(([kind, n]) => Array.from({ length: n ?? 0 }, () => kind as PieceKind));

const isFrontKind = (kind: PieceKind) => kind === 'p' || kind === 'm';

/**
 * The auto-placement button: king on lane 4 of the back rank, pawns and draughts men in front,
 * the rest on the back rank in familiar spots (rook-likes in the corners, queen-likes in the
 * middle), overflow onto whatever is free.
 */
export function autoPlace(purchase: Purchase): Placed[] {
  const taken = new Set<string>(['4,0']);
  const placed: Placed[] = [{ lane: 4, depth: 0, kind: 'k' }];
  const put = (kind: PieceKind, depth: number, lanes: readonly number[]) => {
    const lane = lanes.find((l) => !taken.has(`${l},${depth}`));
    if (lane === undefined) return false;
    taken.add(`${lane},${depth}`);
    placed.push({ lane, depth, kind });
    return true;
  };
  const pieces = expand(purchase).sort((a, b) => PIECES[b].value - PIECES[a].value);
  for (const kind of pieces.filter(isFrontKind)) if (!put(kind, 1, FRONT_ORDER)) put(kind, 0, FRONT_ORDER);
  for (const kind of pieces.filter((k) => !isFrontKind(k))) if (!put(kind, 0, BACK_PREFERENCE[kind])) put(kind, 1, FRONT_ORDER);
  return placed;
}

/** Chess960 with Draft: the king and pieces go to random back-rank squares, pawns and men in front. */
export function shufflePlacement(purchase: Purchase, random: () => number): Placed[] {
  const shuffled = (items: number[]) => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j]!, items[i]!];
    }
    return items;
  };
  const pieces = expand(purchase);
  const back = ['k' as PieceKind, ...pieces.filter((k) => !isFrontKind(k))];
  const front = pieces.filter(isFrontKind);
  const spots = [
    ...shuffled([0, 1, 2, 3, 4, 5, 6, 7]).map((lane) => [lane, 0]),
    ...shuffled([0, 1, 2, 3, 4, 5, 6, 7]).map((lane) => [lane, 1]),
  ];
  const placed: Placed[] = [];
  const take = (kind: PieceKind, depth: number) => {
    const i = spots.findIndex((s) => s[1] === depth);
    // Prefer the wanted rank; when it is full, take any free square.
    const [lane, d] = spots.splice(Math.max(i, 0), 1)[0]!;
    placed.push({ lane: lane!, depth: d!, kind });
  };
  for (const kind of back) take(kind, 0);
  for (const kind of front) take(kind, 1);
  return placed;
}

/** A friendly reason the placement does not match the purchase or the rules, or null. */
export function validatePlacement(purchase: Purchase, placement: readonly Placed[]): string | null {
  const seen = new Set<string>();
  for (const { lane, depth } of placement) {
    if (!Number.isInteger(lane) || lane < 0 || lane > 7 || (depth !== 0 && depth !== 1)) return 'Place pieces on your first two ranks.';
    const key = `${lane},${depth}`;
    if (seen.has(key)) return 'Two pieces on one square.';
    seen.add(key);
  }
  if (placement.filter((p) => p.kind === 'k').length !== 1) return 'You need exactly one king.';
  const placedKinds = placement
    .filter((p) => p.kind !== 'k')
    .map((p) => p.kind)
    .sort();
  if (placedKinds.join() !== expand(purchase).sort().join()) return 'Place exactly the pieces you bought.';
  return null;
}
