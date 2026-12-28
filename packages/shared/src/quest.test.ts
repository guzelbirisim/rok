import { describe, expect, it } from 'vitest';
import { accuracyStars, moveStars, starsText } from './quest';

describe('accuracyStars', () => {
  it('gives every win a star, and more from 85 and 95', () => {
    expect([0, 84, 85, 94, 95, 100].map(accuracyStars)).toEqual([1, 1, 2, 2, 3, 3]);
  });
});

describe('moveStars', () => {
  it('drops a star after 25, 40 and 60 moves', () => {
    expect([1, 25, 26, 40, 41, 60, 61].map(moveStars)).toEqual([3, 3, 2, 2, 1, 1, 0]);
  });
});

describe('starsText', () => {
  it('fills earned stars and outlines the rest', () => {
    expect(starsText(3)).toBe('⭐⭐⭐');
    expect(starsText(1)).toBe('⭐☆☆');
    expect(starsText(0)).toBe('☆☆☆');
  });
});
