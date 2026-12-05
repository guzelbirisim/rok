import { type Messages, setupI18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { describe, expect, it, vi } from 'vitest';
import { catalogLoader, loadCatalog } from './catalogs';
import { cachedCompiler, compileSource } from './compile';

describe('catalogLoader', () => {
  it('never downloads English', async () => {
    const tr = vi.fn(async () => ({ messages: {} }));
    expect(await catalogLoader({ tr })('en')).toEqual({});
    expect(tr).not.toHaveBeenCalled();
  });

  it('downloads a language once', async () => {
    const tr = vi.fn(async () => ({ messages: { a: ['A'] } }));
    const load = catalogLoader({ tr });
    expect(await Promise.all([load('tr'), load('tr')])).toEqual([{ a: ['A'] }, { a: ['A'] }]);
    expect(await load('tr')).toEqual({ a: ['A'] });
    expect(tr).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed download', async () => {
    const tr = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ messages: { a: ['A'] } });
    const load = catalogLoader({ tr });
    await expect(load('tr')).rejects.toThrow('offline');
    expect(await load('tr')).toEqual({ a: ['A'] });
    expect(tr).toHaveBeenCalledTimes(2);
  });
});

describe('the Turkish catalog', () => {
  function i18nWith(locale: 'en' | 'tr', messages: Messages) {
    const i18n = setupI18n({ locale, messages: { [locale]: messages } });
    i18n.setMessagesCompiler(cachedCompiler(compileSource));
    return i18n;
  }

  it('translates by the ids the macros generate', async () => {
    const i18n = i18nWith('tr', await loadCatalog('tr'));
    expect(i18n._(msg`Settings`)).toBe('Ayarlar');
    expect(i18n._(msg`Language`)).toBe('Dil');
  });

  it('English renders from the source text without a catalog', () => {
    const i18n = i18nWith('en', {});
    expect(i18n._(msg`Settings`)).toBe('Settings');
  });

  it('a message missing from the catalog falls back to its English text', async () => {
    const i18n = i18nWith('tr', await loadCatalog('tr'));
    const count = 3;
    expect(i18n._(msg`Not in any catalog: ${count} moves`)).toBe('Not in any catalog: 3 moves');
  });
});
