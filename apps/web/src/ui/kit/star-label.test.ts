import { describe, expect, it } from 'vitest';
import { starsLabel } from './star-label';

describe('starsLabel', () => {
  it('names the rating for screen readers', () => {
    expect(starsLabel(2)).toBe('2 of 3 stars');
    expect(starsLabel(0)).toBe('0 of 3 stars');
    expect(starsLabel(1, 1)).toBe('1 of 1 star');
  });

  it('clamps out-of-range values', () => {
    expect(starsLabel(5)).toBe('3 of 3 stars');
    expect(starsLabel(-1)).toBe('0 of 3 stars');
  });
});
