import { describe, expect, it } from 'vitest';
import { i18nIn, inEnglish } from '@/lib/i18n/testing';
import { starsLabel } from './star-label';

describe('starsLabel', () => {
  it('names the rating for screen readers', () => {
    expect(inEnglish(starsLabel(2))).toBe('2 of 3 stars');
    expect(inEnglish(starsLabel(0))).toBe('0 of 3 stars');
    expect(inEnglish(starsLabel(1, 1))).toBe('1 of 1 star');
  });

  it('clamps out-of-range values', () => {
    expect(inEnglish(starsLabel(5))).toBe('3 of 3 stars');
    expect(inEnglish(starsLabel(-1))).toBe('0 of 3 stars');
  });

  it('reads in Turkish', async () => {
    expect((await i18nIn('tr'))._(starsLabel(2))).toBe('3 yıldızdan 2');
  });
});
