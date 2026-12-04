import { describe, expect, it } from 'vitest';
import { createConfig, seededRandom } from './config';
import { autoComplete, autoPlace, DRAFT_BUDGET, purchaseCost, shufflePlacement, validatePlacement, validatePurchase } from './draft';
import { legalMoves, newGame } from './game';
import { BOARD_8, squareName } from './geometry';
import { armyState, startArmy } from './position';

const STANDARD = { q: 1, r: 2, b: 2, n: 2, p: 8 };

describe('draft purchases', () => {
  it('accepts anything within 39 points and 15 pieces', () => {
    expect(validatePurchase(STANDARD, false)).toBeNull();
    expect(purchaseCost(STANDARD)).toBe(DRAFT_BUDGET);
    expect(validatePurchase({ q: 4, p: 3 }, false)).toBeNull();
  });

  it('explains what is wrong', () => {
    expect(validatePurchase({ q: 5 }, false)).toBe('That costs more than 39 points.');
    expect(validatePurchase({ p: 16 }, false)).toBe('Only 15 pieces fit next to your king.');
    expect(validatePurchase({ k: 1 }, false)).toBe('Your king is free and already in.');
    expect(validatePurchase({ a: 1 }, false)).toBe('That piece is not for sale here.');
    expect(validatePurchase({ a: 1, m: 3 }, true)).toBeNull();
    expect(validatePurchase({ p: 1.5 }, false)).toBe('Counts must be whole numbers.');
  });

  it('auto-completes an empty draft to the standard army', () => {
    expect(autoComplete({})).toEqual(STANDARD);
  });

  it('auto-completes a partial draft without breaking the budget or the squares', () => {
    for (const start of [{ a: 1 }, { q: 3 }, { p: 15 }, { m: 4, c: 2 }, { n: 1, b: 1 }]) {
      const done = autoComplete(start);
      expect(validatePurchase(done, true)).toBeNull();
      for (const [kind, n] of Object.entries(start)) expect(done[kind as keyof typeof done]).toBeGreaterThanOrEqual(n);
    }
    expect(autoComplete({ a: 1 })).toEqual({ a: 1, q: 1, r: 2, b: 2, p: 2 });
  });
});

describe('draft placement', () => {
  it('auto-places the standard army in the standard setup', () => {
    const config = createConfig({ variant: 'standard', guests: false, fog: false, draft: false }, { format: 'duel', seed: 1 });
    const key = (p: { lane: number; depth: number; kind: string }) => `${p.lane}${p.depth}${p.kind}`;
    expect(autoPlace(STANDARD).map(key).sort()).toEqual(startArmy(config, 'white').map(key).sort());
  });

  it('auto-places any valid purchase legally', () => {
    for (const purchase of [{ p: 15 }, { n: 9, p: 6 }, { a: 2, w: 3 }, {}]) {
      expect(validatePlacement(purchase, autoPlace(purchase))).toBeNull();
    }
  });

  it('rejects bad placements', () => {
    const good = autoPlace(STANDARD);
    expect(validatePlacement(STANDARD, [...good.slice(1), { lane: 4, depth: 2, kind: 'k' }])).toBe('Place pieces on your first two ranks.');
    expect(validatePlacement(STANDARD, [...good.slice(0, -1), { ...good[1]!, kind: 'p' }])).toBe('Two pieces on one square.');
    expect(validatePlacement({ ...STANDARD, p: 7 }, good)).toBe('Place exactly the pieces you bought.');
    expect(
      validatePlacement(
        STANDARD,
        good.filter((p) => p.kind !== 'k'),
      ),
    ).toBe('You need exactly one king.');
  });

  it('shuffles Chess960 drafts the same way for the same seed', () => {
    const a = shufflePlacement(STANDARD, seededRandom(3));
    expect(shufflePlacement(STANDARD, seededRandom(3))).toEqual(a);
    expect(validatePlacement(STANDARD, a)).toBeNull();
    expect(a.filter((p) => p.kind === 'p').every((p) => p.depth === 1)).toBe(true);
  });

  it('starts a game from both drafts, mirrored for Black, with castling where it fits', () => {
    const config = createConfig({ variant: 'standard', guests: true, fog: false, draft: true }, { format: 'duel', seed: 1 });
    const white = autoPlace(autoComplete({ a: 1 }));
    const black = autoPlace({ m: 8, c: 2, r: 1 });
    const game = newGame(config, { white, black });
    expect(
      squareName(
        BOARD_8,
        game.position.board.findIndex((p) => p?.army === 'black' && p.kind === 'k'),
      ),
    ).toBe('e8');
    expect(game.position.board.filter((p) => p?.army === 'black' && p.kind === 'm')).toHaveLength(8);
    expect(armyState(game.position, 'white').castling).toHaveLength(2);
    expect(armyState(game.position, 'black').castling).toHaveLength(1);
    expect(legalMoves(game).length).toBeGreaterThan(0);
  });

  it('needs every placement for a draft game', () => {
    const config = createConfig({ variant: 'standard', guests: false, fog: false, draft: true }, { format: 'duel', seed: 1 });
    expect(() => newGame(config, { white: autoPlace(STANDARD) })).toThrow('Missing draft placement for black.');
  });
});
