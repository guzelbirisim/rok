import { purchaseCost, validatePlacement } from '@rok/rules/chaos';
import { describe, expect, it } from 'vitest';
import { arrange, buy, canBuy, type Draft, EMPTY_DRAFT, fillUp, pointsLeft, sell, swap } from './draftLogic';

const buyAll = (kinds: string, guests = false): Draft =>
  [...kinds].reduce((d, kind) => buy(d, kind as Parameters<typeof buy>[1], guests), EMPTY_DRAFT);

describe('draft logic', () => {
  it('spends points and keeps every bought piece on the board', () => {
    const draft = buyAll('qpp');
    expect(pointsLeft(draft.purchase)).toBe(39 - 11);
    expect(draft.placement).toContainEqual({ lane: 3, depth: 0, kind: 'q' });
    expect(draft.placement).toContainEqual({ lane: 3, depth: 1, kind: 'p' });
    expect(draft.placement).toContainEqual({ lane: 4, depth: 1, kind: 'p' });
    expect(validatePlacement(draft.purchase, draft.placement)).toBeNull();
  });

  it('refuses what the budget or the pool cannot take', () => {
    const draft = buyAll('qqqqp');
    expect(pointsLeft(draft.purchase)).toBe(2);
    expect(canBuy(draft.purchase, 'n', false)).toBe(false);
    expect(buy(draft, 'n', false)).toBe(draft);
    expect(canBuy(EMPTY_DRAFT.purchase, 'a', false)).toBe(false);
    expect(canBuy(EMPTY_DRAFT.purchase, 'a', true)).toBe(true);
    expect(canBuy(buyAll('ppppppppppppppp').purchase, 'p', false)).toBe(false);
  });

  it('sells the piece bought last and drops the kind when none are left', () => {
    const draft = sell(buyAll('rpr'), 'r');
    expect(draft.purchase).toEqual({ r: 1, p: 1 });
    expect(validatePlacement(draft.purchase, draft.placement)).toBeNull();
    expect(sell(sell(draft, 'r'), 'p').purchase).toEqual({});
    expect(sell(draft, 'k')).toBe(draft);
  });

  it('swaps two squares or moves onto an empty one', () => {
    const draft = buyAll('q');
    const moved = swap(draft.placement, { lane: 4, depth: 0 }, { lane: 3, depth: 0 });
    expect(moved).toContainEqual({ lane: 3, depth: 0, kind: 'k' });
    expect(moved).toContainEqual({ lane: 4, depth: 0, kind: 'q' });
    expect(swap(moved, { lane: 3, depth: 0 }, { lane: 0, depth: 1 })).toContainEqual({ lane: 0, depth: 1, kind: 'k' });
    expect(swap(moved, { lane: 7, depth: 1 }, { lane: 0, depth: 0 })).toEqual(moved);
  });

  it('fills up to a legal army and arranges it the engine way', () => {
    const draft = fillUp(buyAll('a', true), true);
    expect(purchaseCost(draft.purchase)).toBeLessThanOrEqual(39);
    expect(draft.purchase.a).toBe(1);
    expect(validatePlacement(draft.purchase, draft.placement)).toBeNull();
    const tidy = arrange(draft);
    expect(tidy.placement).toContainEqual({ lane: 4, depth: 0, kind: 'k' });
    expect(validatePlacement(tidy.purchase, tidy.placement)).toBeNull();
  });
});
