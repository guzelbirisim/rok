import { type Messages, setupI18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { isReadyLocale, LOCALES } from '@rok/shared';
import { describe, expect, it, vi } from 'vitest';
import { type CatalogImporters, catalogLoader, loadCatalog } from './catalogs';
import { cachedCompiler, compileSource } from './compile';
import { i18nIn } from './testing';

/** Importers where only Turkish is expected to load. */
function onlyTurkish(tr: CatalogImporters['tr']): CatalogImporters {
  const importers = {} as CatalogImporters;
  for (const locale of LOCALES) if (locale !== 'en') importers[locale] = () => Promise.reject(new Error('unexpected language'));
  return { ...importers, tr };
}

describe('catalogLoader', () => {
  it('never downloads English', async () => {
    const tr = vi.fn(async () => ({ messages: {} }));
    expect(await catalogLoader(onlyTurkish(tr))('en')).toEqual({});
    expect(tr).not.toHaveBeenCalled();
  });

  it('downloads a language once', async () => {
    const tr = vi.fn(async () => ({ messages: { a: ['A'] } }));
    const load = catalogLoader(onlyTurkish(tr));
    expect(await Promise.all([load('tr'), load('tr')])).toEqual([{ a: ['A'] }, { a: ['A'] }]);
    expect(await load('tr')).toEqual({ a: ['A'] });
    expect(tr).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed download', async () => {
    const tr = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ messages: { a: ['A'] } });
    const load = catalogLoader(onlyTurkish(tr));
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

describe('languages still being translated', () => {
  it('show English, never blank, where an entry has no translation yet', async () => {
    for (const locale of LOCALES.filter((l) => !isReadyLocale(l))) {
      const i18n = await i18nIn(locale);
      expect(i18n._(msg`Settings`), locale).toBe('Settings');
      // A learndata entry (packages/shared/src/learn): an explicit id, with its English as the message.
      expect(i18n._('Checkpoint'), locale).toBe('Checkpoint');
    }
  });
});
