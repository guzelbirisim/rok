import { describe, expect, it } from 'vitest';
import {
  CHAOS_VARIANTS,
  type ChaosConfig,
  chess960BackRank,
  createConfig,
  FFA_VARIANTS,
  NO_DRAFT_VARIANTS,
  rollGuestSwaps,
  rollMutators,
  STANDARD_BACK_RANK,
  seededRandom,
  validateConfig,
  validateMutators,
} from './config';
import { newGame } from './game';
import { toFen } from './serialize';

describe('Chess960 back ranks', () => {
  it('numbers the standard setup 518', () => {
    expect(chess960BackRank(518)).toEqual(STANDARD_BACK_RANK);
    expect(chess960BackRank(0).join('')).toBe('bbqnnrkr');
  });

  it('gives 960 different legal setups', () => {
    const all = new Set<string>();
    for (let i = 0; i < 960; i++) {
      const rank = chess960BackRank(i);
      const at = (kind: string) => rank.flatMap((k, lane) => (k === kind ? [lane] : []));
      const [b1, b2] = at('b');
      const [r1, r2] = at('r');
      expect((b1! + b2!) % 2).toBe(1);
      expect(r1! < at('k')[0]! && at('k')[0]! < r2!).toBe(true);
      all.add(rank.join(''));
    }
    expect(all.size).toBe(960);
  });
});

describe('seeded setups', () => {
  const mutators = { variant: 'chess960', guests: true, fog: false, draft: false } as const;

  it('rolls the same config from the same seed', () => {
    expect(createConfig(mutators, { format: 'duel', seed: 42 })).toEqual(createConfig(mutators, { format: 'duel', seed: 42 }));
    const fens = new Set([1, 2, 3, 4, 5].map((seed) => toFen(newGame(createConfig(mutators, { format: 'duel', seed })))));
    expect(fens.size).toBeGreaterThan(1);
  });

  it('mirrors guest swaps for both sides', () => {
    const game = newGame(createConfig({ variant: 'standard', guests: true, fog: false, draft: false }, { format: 'duel', seed: 9 }));
    const board = game.position.board;
    for (let sq = 0; sq < 16; sq++) {
      const mirror = (7 - (sq >> 3)) * 8 + (sq % 8);
      expect(board[sq]?.kind).toBe(board[mirror]?.kind);
    }
    expect(game.config.swaps.length).toBeGreaterThanOrEqual(2);
  });

  it('never swaps the king, in any Chess960 setup', () => {
    for (let seed = 0; seed < 300; seed++) {
      const random = seededRandom(seed);
      const back = chess960BackRank(Math.floor(random() * 960));
      for (const swap of rollGuestSwaps(random, back)) expect(swap.depth === 1 || back[swap.lane] !== 'k').toBe(true);
    }
  });

  it('rolls only combinations that are allowed', () => {
    for (let seed = 0; seed < 200; seed++) {
      const duel = rollMutators(seededRandom(seed), 'duel');
      expect(validateMutators(duel, 'duel')).toBeNull();
      const ffa = rollMutators(seededRandom(seed), 'ffa');
      expect(FFA_VARIANTS).toContain(ffa.variant);
      expect(validateMutators(ffa, 'ffa')).toBeNull();
    }
  });
});

describe('mutator rules', () => {
  it('keeps free-for-all to Standard and Atomic', () => {
    for (const variant of CHAOS_VARIANTS) {
      const problem = validateMutators({ variant, guests: false, fog: false, draft: false }, 'ffa');
      expect(problem === null).toBe(FFA_VARIANTS.includes(variant));
    }
  });

  it('keeps Draft away from Antichess, Horde and Crazyhouse', () => {
    for (const variant of NO_DRAFT_VARIANTS) {
      expect(validateMutators({ variant, guests: false, fog: false, draft: true }, 'duel')).toBe(
        'Draft does not mix with Antichess, Horde or Crazyhouse.',
      );
    }
  });

  it('checks seats and swaps', () => {
    const base: ChaosConfig = {
      variant: 'standard',
      guests: true,
      fog: false,
      draft: false,
      format: 'ffa',
      armies: ['red', 'blue'],
      swaps: [],
      chess960: null,
    };
    expect(validateConfig(base)).toBe('Wrong number of players.');
    expect(validateConfig({ ...base, armies: ['red', 'white', 'blue'] })).toBe('Those seats do not exist on this board.');
    expect(validateConfig({ ...base, armies: ['red', 'blue', 'green'], swaps: [{ lane: 4, depth: 0, kind: 'a' }] })).toBe(
      'The king can not be swapped.',
    );
    expect(validateConfig({ ...base, armies: ['red', 'blue', 'green'] })).toBeNull();
  });
});
