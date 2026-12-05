// For tests: renders descriptors the way the app does, without the app's startup.
import { type I18n, type MessageDescriptor, type Messages, setupI18n } from '@lingui/core';
import type { Locale } from '@rok/shared';
import { loadCatalog } from './catalogs';
import { cachedCompiler, compileSource } from './compile';

function instance(locale: Locale, messages: Messages): I18n {
  const i18n = setupI18n({ locale, messages: { [locale]: messages } });
  i18n.setMessagesCompiler(cachedCompiler(compileSource));
  return i18n;
}

/** English without a catalog, for helpers that take an `I18n` (they render several messages into one). */
export const english = instance('en', {});

/** A descriptor (from `msg` or a helper returning one) as English text: `expect(english(label)).toBe('Classic')`. */
export function inEnglish(descriptor: MessageDescriptor): string {
  return english._(descriptor);
}

/** An i18n instance with the real catalogs of `locale`, for checking a translation: `(await i18nIn('tr'))._(d)`. */
export async function i18nIn(locale: Locale): Promise<I18n> {
  return instance(locale, await loadCatalog(locale));
}
