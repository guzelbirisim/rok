import { describe, expect, it } from 'vitest';
import { resolveLocale } from './locale';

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
    expect(resolveLocale({ setting: 'auto', discord: null, browser: ['de-DE', 'tr-TR', 'en'] })).toBe('tr');
    expect(resolveLocale({ setting: 'auto', discord: 'de', browser: ['tr'] })).toBe('tr');
  });

  it('falls back to English', () => {
    expect(resolveLocale({ setting: 'auto', discord: 'ja', browser: ['de-DE', 'fr'] })).toBe('en');
    expect(resolveLocale({ setting: 'auto', discord: null, browser: [] })).toBe('en');
  });
});
