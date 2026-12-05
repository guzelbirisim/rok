import { describe, expect, it } from 'vitest';
import { detectLocale, isReadyLocale, LOCALES, matchLocale, negotiateLocale, READY_LOCALES } from './i18n';

describe('matchLocale', () => {
  it.each([
    ['tr', 'tr'],
    ['tr-TR', 'tr'],
    ['TR_tr', 'tr'],
    ['en-GB', 'en'],
    ['es-ES', 'es'],
    ['es-419', 'es'],
    ['pt-BR', 'pt-BR'],
    ['pt-PT', 'pt-BR'],
    ['de', 'de'],
    ['fr-CA', 'fr'],
    ['ru', 'ru'],
    ['ja', null],
    ['', null],
    [null, null],
  ])('%s → %s', (tag, locale) => {
    expect(matchLocale(tag)).toBe(locale);
  });
});

describe('detectLocale', () => {
  it('only picks ready languages', () => {
    for (const locale of LOCALES) expect(detectLocale(locale)).toBe(isReadyLocale(locale) ? locale : null);
    expect(READY_LOCALES).toContain('en');
  });
});

describe('negotiateLocale', () => {
  it('takes the highest quality ready language', () => {
    expect(negotiateLocale('ja-JP,ja;q=0.9,tr;q=0.8,en;q=0.7')).toBe('tr');
    expect(negotiateLocale('en;q=0.5,tr;q=0.9')).toBe('tr');
    expect(negotiateLocale('tr-TR')).toBe('tr');
  });

  it('keeps header order on equal quality', () => {
    expect(negotiateLocale('en-US,tr')).toBe('en');
  });

  it('ignores q=0 and falls back to English', () => {
    expect(negotiateLocale('tr;q=0,ja')).toBe('en');
    expect(negotiateLocale(undefined)).toBe('en');
    expect(negotiateLocale('*')).toBe('en');
  });
});
