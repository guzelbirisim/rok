import type { RatingPoint } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { indexAt, inRange, scaleOf, xOf, yOf } from './historyChart';

const DAY = 86_400_000;
const point = (at: number): RatingPoint => ({ gameId: String(at), at, rating: 1000, change: 0, opponent: null });

describe('rating history graph', () => {
  it('keeps the games of the last days, or all', () => {
    const points = [point(0), point(70 * DAY), point(95 * DAY)];
    expect(inRange(points, 30, 100 * DAY).map((p) => p.at)).toEqual([70 * DAY, 95 * DAY]);
    expect(inRange(points, 'all', 100 * DAY)).toHaveLength(3);
  });

  it('scales around the ratings, never zoomed in too far, with the tiers in between', () => {
    expect(scaleOf([1000, 1000])).toEqual({ low: 940, high: 1060, tiers: [{ id: 'silver', from: 1000 }] });
    const wide = scaleOf([690, 1310]);
    expect(wide.tiers.map((t) => t.id)).toEqual(['bronze', 'silver', 'gold']);
    expect(yOf(wide.high, wide)).toBe(0);
    expect(yOf(wide.low, wide)).toBe(100);
    expect(scaleOf([5]).low).toBe(0);
  });

  it('finds the game under a finger, also past the edges and with one game', () => {
    expect([-5, 0, 49, 51, 130].map((x) => indexAt(x, 3))).toEqual([0, 0, 1, 1, 2]);
    expect(indexAt(80, 1)).toBe(0);
    expect(xOf(0, 1)).toBe(50);
  });
});
