import { isReadyLocale, LOCALES } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { isLanguageSetting, resolveLocale } from './locale';

describe('resolveLocale', () => {
  it('uses a chosen language over Discord and the browser', () => {
    expect(resolveLocale({ setting: 'en', discord: 'tr', browser: ['tr-TR'] })).toBe('en');
    expect(resolveLocale({ setting: 'tr', discord: 'en-US', browser: ['en-US'] })).toBe('tr');
  });

  it('Auto prefers the Discord language', () => {
    expect(resolveLocale({ setting: 'auto', discord: 'tr', browser: ['en-US'] })).toBe('tr');
    expect(resolveLocale({ setting: 'auto', discord: 'en-GB', browser: ['tr-TR'] })).toBe('en');
  });

  it('Auto takes the first supported browser language when Discord gives none we speak', () => {
    expect(resolveLocale({ setting: 'auto', discord: null, browser: ['ja-JP', 'tr-TR', 'en'] })).toBe('tr');
    expect(resolveLocale({ setting: 'auto', discord: 'ja', browser: ['tr'] })).toBe('tr');
  });

  it('Auto skips languages that are not ready yet', () => {
    for (const locale of LOCALES.filter((l) => !isReadyLocale(l)))
      expect(resolveLocale({ setting: 'auto', discord: locale, browser: [locale, 'tr'] })).toBe('tr');
  });

  it('falls back to English', () => {
    expect(resolveLocale({ setting: 'auto', discord: 'ja', browser: ['ko-KR', 'zh'] })).toBe('en');
    expect(resolveLocale({ setting: 'auto', discord: null, browser: [] })).toBe('en');
  });

  it('a dev override wins, ready or not', () => {
    for (const locale of LOCALES) expect(resolveLocale({ override: locale, setting: 'tr', discord: 'tr', browser: [] })).toBe(locale);
  });
});

describe('isLanguageSetting', () => {
  it('keeps Auto and ready languages, drops the rest', () => {
    expect(isLanguageSetting('auto')).toBe(true);
    for (const locale of LOCALES) expect(isLanguageSetting(locale)).toBe(isReadyLocale(locale));
    expect(isLanguageSetting('tr-TR')).toBe(false);
    expect(isLanguageSetting('ja')).toBe(false);
  });
});
