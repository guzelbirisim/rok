import { RATING_TIERS, type RatingTier } from '@rok/rules';
import type { RatingPoint } from '@rok/shared';

const DAY_MS = 24 * 60 * 60_000;
/** The graph never zooms in further than this, so a few points up or down don't look like a mountain. */
const MIN_SPAN = 120;

export type HistoryRange = 30 | 90 | 'all';

export function inRange(points: readonly RatingPoint[], range: HistoryRange, now: number): RatingPoint[] {
  return range === 'all' ? [...points] : points.filter((p) => p.at >= now - range * DAY_MS);
}

export interface Scale {
  low: number;
  high: number;
  /** Tiers that start inside the graph. */
  tiers: { id: RatingTier; from: number }[];
}

/** What the graph's bottom and top stand for, in round tens around the ratings shown. */
export function scaleOf(ratings: readonly number[]): Scale {
  const min = Math.min(...ratings);
  const max = Math.max(...ratings);
  const spare = Math.max(10, (MIN_SPAN - (max - min)) / 2);
  const low = Math.max(0, Math.floor((min - spare) / 10) * 10);
  const high = Math.ceil((max + spare) / 10) * 10;
  return { low, high, tiers: RATING_TIERS.filter((t) => t.from > low && t.from < high) };
}

/** Percent from the top for a rating, and from the left for the i-th of `n` games. */
export const yOf = (rating: number, { low, high }: Scale) => ((high - rating) / (high - low)) * 100;
export const xOf = (i: number, n: number) => (n < 2 ? 50 : (i / (n - 1)) * 100);
/** The game nearest to `percent` from the left. */
export const indexAt = (percent: number, n: number) => Math.min(n - 1, Math.max(0, Math.round((percent / 100) * (n - 1))));
