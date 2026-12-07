import { describe, expect, it } from 'vitest';
import { rulerPct, trendKind } from './ratingCard';

describe('estimated rating card', () => {
  it('places ratings on the ruler and keeps the ends on it', () => {
    expect(rulerPct(100)).toBe(0);
    expect(rulerPct(1200)).toBe(50);
    expect(rulerPct(50)).toBe(0);
    expect(rulerPct(2800)).toBe(100);
  });

  it('calls small changes steady', () => {
    expect(trendKind(20)).toBe('steady');
    expect(trendKind(-20)).toBe('steady');
    expect(trendKind(30)).toBe('up');
    expect(trendKind(-30)).toBe('down');
  });
});
