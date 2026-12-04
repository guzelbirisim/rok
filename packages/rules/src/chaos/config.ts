import { type ArmyId, type BoardShape, DUEL_ARMIES, FFA_ARMIES } from './geometry';
import type { GuestKind, PieceKind } from './pieces';

/** Rule roulette: one per game. */
export const CHAOS_VARIANTS = ['standard', 'koth', 'threeCheck', 'atomic', 'antichess', 'crazyhouse', 'horde', 'chess960'] as const;
export type ChaosVariant = (typeof CHAOS_VARIANTS)[number];

/** Free-for-all plays on the cross board, where only these variants work. */
export const FFA_VARIANTS: readonly ChaosVariant[] = ['standard', 'atomic'];
/** Variants that don't mix with Draft: their armies are fixed by the variant. */
export const NO_DRAFT_VARIANTS: readonly ChaosVariant[] = ['antichess', 'horde', 'crazyhouse'];

/** `duel`: two armies on 8x8. `ffa`: 3 or 4 armies on the cross board. */
export type ChaosFormat = 'duel' | 'ffa';

/** The switches players pick or roll in the lobby. */
export interface ChaosMutators {
  variant: ChaosVariant;
  /** Pieces from other games: swapped into the start setup, or buyable in Draft. */
  guests: boolean;
  /** Fog of war. Turns check off: kings can walk into danger and capturing the king wins. */
  fog: boolean;
  /** Each side buys and places its own army before move 1. */
  draft: boolean;
}

/** One start-setup swap, in army-relative coordinates so it is mirrored for every army. */
export interface GuestSwap {
  lane: number;
  depth: number;
  kind: GuestKind;
}

/** Everything needed to set up a game: the mutators plus the rolled details. Plain JSON. */
export interface ChaosConfig extends ChaosMutators {
  format: ChaosFormat;
  /** Seated armies in turn order: white, black for a duel; 3 or 4 of red, blue, yellow, green (clockwise) for ffa. */
  armies: ArmyId[];
  /** Guest swaps applied to every army's start setup; empty without Guests or with Draft. */
  swaps: GuestSwap[];
  /** Chess960 start position number (Scharnagl, 0..959; 518 is the normal setup); null outside Chess960. */
  chess960: number | null;
}

export const shapeOf = (config: Pick<ChaosConfig, 'format'>): BoardShape => (config.format === 'duel' ? '8x8' : 'cross');

/** Fog and free-for-all play without check, as does Antichess (its king is a normal piece). */
export const usesCheck = (config: Pick<ChaosConfig, 'format' | 'fog' | 'variant'>): boolean =>
  config.format === 'duel' && !config.fog && config.variant !== 'antichess';

/** A friendly reason the combination can't be played, or null when it is fine. */
export function validateMutators(mutators: ChaosMutators, format: ChaosFormat): string | null {
  if (!CHAOS_VARIANTS.includes(mutators.variant)) return 'Unknown variant.';
  if (format === 'ffa' && !FFA_VARIANTS.includes(mutators.variant)) return 'Free-for-all plays Standard or Atomic only.';
  if (mutators.draft && NO_DRAFT_VARIANTS.includes(mutators.variant)) return 'Draft does not mix with Antichess, Horde or Crazyhouse.';
  return null;
}

export function validateConfig(config: ChaosConfig): string | null {
  const problem = validateMutators(config, config.format);
  if (problem) return problem;
  const seats = config.format === 'duel' ? DUEL_ARMIES : FFA_ARMIES;
  if (config.armies.some((army) => !seats.includes(army)) || new Set(config.armies).size !== config.armies.length) {
    return 'Those seats do not exist on this board.';
  }
  if (config.format === 'duel' ? config.armies.length !== 2 : config.armies.length < 3) return 'Wrong number of players.';
  if ((config.variant === 'chess960') !== (config.chess960 !== null)) return 'Chess960 needs a start position number.';
  if (config.chess960 !== null && !(Number.isInteger(config.chess960) && config.chess960 >= 0 && config.chess960 < 960)) {
    return 'Chess960 positions are numbered 0 to 959.';
  }
  if (config.swaps.length > 0 && (!config.guests || config.draft)) return 'Guest swaps need Guests on and Draft off.';
  const back = backRankOf(config);
  const taken = new Set<string>();
  for (const swap of config.swaps) {
    const key = `${swap.lane},${swap.depth}`;
    if (swap.lane < 0 || swap.lane > 7 || (swap.depth !== 0 && swap.depth !== 1) || taken.has(key)) return 'Bad guest swap.';
    if (swap.depth === 0 && back[swap.lane] === 'k') return 'The king can not be swapped.';
    taken.add(key);
  }
  return null;
}

/** Seeded random numbers in [0, 1) (mulberry32), so every roll can be replayed from its seed. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(random: () => number, items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

export const STANDARD_BACK_RANK: readonly PieceKind[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

/** The Chess960 back rank for a start position number (Scharnagl numbering, 518 = standard). */
export function chess960BackRank(index: number): PieceKind[] {
  const rank: (PieceKind | null)[] = Array(8).fill(null);
  let n = index;
  rank[(n % 4) * 2 + 1] = 'b';
  n = Math.floor(n / 4);
  rank[(n % 4) * 2] = 'b';
  n = Math.floor(n / 4);
  const place = (kind: PieceKind, nth: number) => {
    let seen = 0;
    for (let i = 0; i < 8; i++) {
      if (rank[i] !== null) continue;
      if (seen === nth) {
        rank[i] = kind;
        return;
      }
      seen++;
    }
  };
  place('q', n % 6);
  n = Math.floor(n / 6);
  const knights = [
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
    [1, 2],
    [1, 3],
    [1, 4],
    [2, 3],
    [2, 4],
    [3, 4],
  ][n]!;
  // Place the later knight first so the earlier one's index still counts the same empty squares.
  place('n', knights[1]!);
  place('n', knights[0]!);
  place('r', 0);
  place('k', 0);
  place('r', 0);
  return rank as PieceKind[];
}

/** The back rank every army starts with (before guest swaps). */
export const backRankOf = (config: Pick<ChaosConfig, 'chess960'>): readonly PieceKind[] =>
  config.chess960 === null ? STANDARD_BACK_RANK : chess960BackRank(config.chess960);

/**
 * Rolls 2 or 3 guest swaps for a back rank: one per group below, never touching the king. Lanes
 * come from where the replaced pieces stand, so the swaps follow a Chess960 shuffle too.
 */
export function rollGuestSwaps(random: () => number, back: readonly PieceKind[] = STANDARD_BACK_RANK): GuestSwap[] {
  const lanesOf = (kind: PieceKind) => back.flatMap((k, lane) => (k === kind ? [lane] : []));
  const groups: (() => GuestSwap[])[] = [
    () => lanesOf('q').map((lane) => ({ lane, depth: 0, kind: 'a' })),
    () => {
      const rooks = lanesOf('r');
      const lane = pick(random, rooks);
      return [{ lane, depth: 0, kind: pick(random, ['c', 'w'] as const) }];
    },
    () => lanesOf('n').map((lane) => ({ lane, depth: 0, kind: 'c' })),
    () => [
      { lane: 2, depth: 1, kind: 'm' },
      { lane: 5, depth: 1, kind: 'm' },
    ],
    () => lanesOf('b').map((lane) => ({ lane, depth: 0, kind: 'w' })),
  ];
  for (let i = groups.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [groups[i], groups[j]] = [groups[j]!, groups[i]!];
  }
  const count = random() < 0.5 ? 2 : 3;
  return groups.slice(0, count).flatMap((group) => group());
}

/** Fills the mutators at random ("Roll the dice"); respects the format's limits. */
export function rollMutators(random: () => number, format: ChaosFormat): ChaosMutators {
  const variant = pick(random, format === 'ffa' ? FFA_VARIANTS : CHAOS_VARIANTS);
  const guests = random() < 0.5;
  const fog = random() < 0.3;
  const draft = !NO_DRAFT_VARIANTS.includes(variant) && random() < 0.3;
  return { variant, guests, fog, draft };
}

/**
 * Turns picked mutators into a full config, rolling the Chess960 position and guest swaps from
 * `seed`. FFA seats default to all four; pass three to leave a slot empty.
 */
export function createConfig(
  mutators: ChaosMutators,
  options: { format: ChaosFormat; seed: number; armies?: readonly ArmyId[] },
): ChaosConfig {
  const random = seededRandom(options.seed);
  const chess960 = mutators.variant === 'chess960' ? Math.floor(random() * 960) : null;
  const armies = [...(options.armies ?? (options.format === 'duel' ? DUEL_ARMIES : FFA_ARMIES))];
  const order = options.format === 'duel' ? DUEL_ARMIES : FFA_ARMIES;
  armies.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const swaps = mutators.guests && !mutators.draft ? rollGuestSwaps(random, backRankOf({ chess960 })) : [];
  const config: ChaosConfig = { ...mutators, format: options.format, armies, swaps, chess960 };
  const problem = validateConfig(config);
  if (problem) throw new Error(problem);
  return config;
}
