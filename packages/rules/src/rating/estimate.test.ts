import { describe, expect, it } from 'vitest';
import { AI_LEVELS } from '../engine/levels';
import {
  BOT_ANCHORS,
  estimateRating,
  nearestLevel,
  RATING_PRIOR,
  type RatedGame,
  ratingPrior,
  ratingRange,
  summarizeRating,
} from './estimate';

const vs = (level: number, score: number, weight = 1): RatedGame => ({ score, weight, opponent: BOT_ANCHORS[level]! });

describe('estimated rating', () => {
  it('anchors every computer level at the number its label shows', () => {
    for (const level of AI_LEVELS) {
      expect(BOT_ANCHORS[level.level]?.rating, level.name).toBe(Number(level.strength.replace(/\D/g, '')));
    }
  });

  it('lands between the levels a player wins and loses against', () => {
    const est = estimateRating([vs(4, 1), vs(4, 1), vs(5, 0), vs(4, 1), vs(5, 0.5)], RATING_PRIOR);
    expect(est.rating).toBeGreaterThan(900);
    expect(est.rating).toBeLessThan(1200);
    expect(est.sd).toBeLessThan(200);
  });

  it("doesn't depend on the order of the games", () => {
    const games = [vs(3, 1), vs(4, 0), vs(4, 1), vs(5, 0), vs(3, 0.5)];
    const a = estimateRating(games, RATING_PRIOR);
    const b = estimateRating([...games].reverse(), RATING_PRIOR);
    expect(a.rating).toBeCloseTo(b.rating, 6);
    expect(a.sd).toBeCloseTo(b.sd, 6);
  });

  it('ignores games with no weight and counts half-weight games less', () => {
    const clean = estimateRating([vs(2, 1), vs(2, 1)], RATING_PRIOR);
    expect(estimateRating([vs(2, 1), vs(2, 1), vs(8, 1, 0)], RATING_PRIOR)).toEqual(clean);
    const half = estimateRating([vs(2, 1, 0.5), vs(2, 1, 0.5)], RATING_PRIOR);
    expect(half.sd).toBeGreaterThan(clean.sd);
  });

  it('starts from the puzzle level only once it has settled', () => {
    expect(ratingPrior(1100, 10)).toEqual(RATING_PRIOR);
    expect(ratingPrior(1100, 30)).toEqual({ rating: 1100, sd: 300 });
  });

  it('rounds the range out to 50s, never below 100', () => {
    expect(ratingRange({ rating: 1127, sd: 172 })).toEqual({ low: 950, high: 1300 });
    expect(ratingRange({ rating: 150, sd: 200 })).toEqual({ low: 100, high: 350 });
  });

  it('suggests the level closest to the estimate, never Grandmaster', () => {
    expect(nearestLevel(1080)).toBe(5);
    expect(nearestLevel(1020)).toBe(4);
    expect(nearestLevel(3000)).toBe(8);
  });

  it('builds up to five counted games, half-weight games counting half', () => {
    expect(summarizeRating([vs(3, 1), vs(3, 0)], RATING_PRIOR)).toEqual({ status: 'building', counted: 2, needed: 3 });
    expect(summarizeRating([vs(3, 1), vs(3, 0), vs(3, 1), vs(3, 1), vs(3, 1, 0.5)], RATING_PRIOR)).toMatchObject({
      status: 'building',
      needed: 1,
    });
  });

  it('calls five easy wins a wide guess and suggests a harder level', () => {
    const summary = summarizeRating([vs(1, 1), vs(1, 1), vs(1, 1), vs(1, 1), vs(1, 1)], RATING_PRIOR);
    expect(summary.status).toBe('wide');
    if (summary.status === 'wide') expect(summary.nextLevel).toBeGreaterThan(1);
  });

  it('shows a ready range with the trend since ten games ago', () => {
    const games = [...Array.from({ length: 10 }, () => vs(3, 0.5)), ...Array.from({ length: 10 }, (_, i) => vs(5, i % 2))];
    const summary = summarizeRating(games, RATING_PRIOR);
    expect(summary.status).toBe('ready');
    if (summary.status !== 'ready') return;
    expect(summary.low).toBeLessThan(summary.rating);
    expect(summary.high).toBeGreaterThan(summary.rating);
    expect(summary.trend?.games).toBe(10);
    expect(summary.trend!.delta).toBeGreaterThan(100);
    expect(summary.trend!.delta % 10).toBe(0);
  });

  it('has no trend before there is an earlier estimate to compare with', () => {
    const games = [vs(4, 1), vs(4, 0), vs(4, 1), vs(5, 0), vs(4, 0.5)];
    const summary = summarizeRating(games, RATING_PRIOR);
    expect(summary).toMatchObject({ status: 'ready', trend: null });
  });
});
