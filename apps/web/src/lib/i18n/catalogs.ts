import type { Messages } from '@lingui/core';
import type { Locale } from '@rok/shared';

export type CatalogImporters = Record<Exclude<Locale, 'en'>, () => Promise<{ messages: Messages }>>;

/**
 * Loads a language's compiled messages, once. English has no catalog: its text is in the code.
 * A failed download is forgotten so the next try fetches again.
 */
export function catalogLoader(importers: CatalogImporters): (locale: Locale) => Promise<Messages> {
  const loaded = new Map<Locale, Promise<Messages>>();
  return (locale) => {
    if (locale === 'en') return Promise.resolve({});
    let catalog = loaded.get(locale);
    if (!catalog) {
      catalog = importers[locale]().then((m) => m.messages);
      catalog.catch(() => loaded.delete(locale));
      loaded.set(locale, catalog);
    }
    return catalog;
  };
}

/** Each language is its own small chunk, compiled from its .po file by the Lingui Vite plugin. */
export const loadCatalog = catalogLoader({
  tr: () => import('../../locales/tr.po'),
});
