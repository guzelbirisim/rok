import { describe, expect, it } from 'vitest';
import { matchLocale, negotiateLocale } from './i18n';

describe('matchLocale', () => {
  it.each([
    ['tr', 'tr'],
    ['tr-TR', 'tr'],
    ['TR_tr', 'tr'],
    ['en-GB', 'en'],
    ['de', null],
    ['', null],
    [null, null],
  ])('%s → %s', (tag, locale) => {
    expect(matchLocale(tag)).toBe(locale);
  });
});

describe('negotiateLocale', () => {
  it('takes the highest quality supported language', () => {
    expect(negotiateLocale('de-DE,de;q=0.9,tr;q=0.8,en;q=0.7')).toBe('tr');
    expect(negotiateLocale('en;q=0.5,tr;q=0.9')).toBe('tr');
    expect(negotiateLocale('tr-TR')).toBe('tr');
  });

  it('keeps header order on equal quality', () => {
    expect(negotiateLocale('en-US,tr')).toBe('en');
  });

  it('ignores q=0 and falls back to English', () => {
    expect(negotiateLocale('tr;q=0,de')).toBe('en');
    expect(negotiateLocale(undefined)).toBe('en');
    expect(negotiateLocale('*')).toBe('en');
  });
});
