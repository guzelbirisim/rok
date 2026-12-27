import { describe, expect, it } from 'vitest';
import { gameRating } from './gameRating';

describe('gameRating', () => {
  it('gives a typical game the rating of a typical player and rises with accuracy', () => {
    expect(gameRating(87.5, 30)).toBe(1550);
    const ratings = [0, 40, 60, 75, 85, 92, 97, 100].map((a) => gameRating(a, 30)!);
    expect(ratings).toEqual([...ratings].sort((a, b) => a - b));
    expect(ratings[0]).toBe(100);
    expect(ratings.at(-1)).toBe(2700);
  });

  it('stays quiet about games too short to judge', () => {
    expect(gameRating(100, 9)).toBeNull();
    expect(gameRating(null, 0)).toBeNull();
  });
});
