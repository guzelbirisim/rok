import { describe, expect, it } from 'vitest';
import { changeText, ratingText } from './ratingText';

describe('rating text', () => {
  it('marks a rating that is still settling', () => {
    expect(ratingText({ rating: 812, provisional: true })).toBe('812?');
    expect(ratingText({ rating: 1240, provisional: false })).toBe('1240');
  });

  it('signs a change', () => {
    expect([changeText(800, 812), changeText(800, 792), changeText(800, 800)]).toEqual(['+12', '−8', '±0']);
  });
});
