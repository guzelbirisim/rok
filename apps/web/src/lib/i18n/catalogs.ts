import type { Messages } from '@lingui/core';
import { LOCALES, type Locale } from '@rok/shared';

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

/** Every area's catalog (`locales/<area>/<lang>.po`), each a small chunk compiled by the Lingui Vite plugin. */
const AREA_CATALOGS = import.meta.glob<{ messages: Messages }>(['../../locales/*/*.po', '!../../locales/*/en.po']);

/** A language's messages from all areas, downloaded together into one map: `npm run i18n:check` fails when two areas translate a message differently. */
function allAreas(locale: Exclude<Locale, 'en'>): () => Promise<{ messages: Messages }> {
  const files = Object.entries(AREA_CATALOGS).filter(([path]) => path.endsWith(`/${locale}.po`));
  return async () => {
    const catalogs = await Promise.all(files.map(([, load]) => load()));
    return { messages: Object.assign({}, ...catalogs.map((c) => c.messages)) };
  };
}

const translated = LOCALES.filter((locale): locale is Exclude<Locale, 'en'> => locale !== 'en');
export const loadCatalog = catalogLoader(Object.fromEntries(translated.map((locale) => [locale, allAreas(locale)])) as CatalogImporters);
