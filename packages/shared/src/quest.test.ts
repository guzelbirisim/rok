import { describe, expect, it } from 'vitest';
import { questStars, starsOnTrack, starsText } from './quest';

describe('questStars', () => {
  it('gives 3, 2 and 1 stars at 25, 40 and 60 moves', () => {
    expect(questStars('won', 1)).toBe(3);
    expect(questStars('won', 25)).toBe(3);
    expect(questStars('won', 26)).toBe(2);
    expect(questStars('won', 40)).toBe(2);
    expect(questStars('won', 41)).toBe(1);
    expect(questStars('won', 60)).toBe(1);
    expect(questStars('won', 61)).toBe(0);
  });

  it('gives nothing for a miss or an attempt still running', () => {
    expect(questStars('failed', 10)).toBe(0);
    expect(questStars('playing', 10)).toBe(0);
  });

  it('caps a win with the safety net used at 2 stars', () => {
    expect(questStars('won', 10, true)).toBe(2);
    expect(questStars('won', 40, true)).toBe(2);
    expect(questStars('won', 41, true)).toBe(1);
    expect(questStars('failed', 10, true)).toBe(0);
  });
});

describe('starsOnTrack', () => {
  it('counts the moves left before the next star drops', () => {
    expect(starsOnTrack(0)).toEqual({ stars: 3, movesLeft: 25 });
    expect(starsOnTrack(14)).toEqual({ stars: 3, movesLeft: 11 });
    expect(starsOnTrack(24)).toEqual({ stars: 3, movesLeft: 1 });
    expect(starsOnTrack(25)).toEqual({ stars: 2, movesLeft: 15 });
    expect(starsOnTrack(40)).toEqual({ stars: 1, movesLeft: 20 });
    expect(starsOnTrack(59)).toEqual({ stars: 1, movesLeft: 1 });
    expect(starsOnTrack(60)).toEqual({ stars: 0, movesLeft: 0 });
  });

  it('starts at 2 stars, kept up to move 40, once the safety net was used', () => {
    expect(starsOnTrack(5, true)).toEqual({ stars: 2, movesLeft: 35 });
    expect(starsOnTrack(40, true)).toEqual({ stars: 1, movesLeft: 20 });
  });
});

describe('starsText', () => {
  it('fills earned stars and outlines the rest', () => {
    expect(starsText(3)).toBe('⭐⭐⭐');
    expect(starsText(1)).toBe('⭐☆☆');
    expect(starsText(0)).toBe('☆☆☆');
  });
});
