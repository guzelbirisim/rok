import { DEFAULT_LOCALE, detectLocale, isReadyLocale, type Locale, matchLocale } from '@rok/shared';

/** The Language setting: Auto follows Discord (inside the Activity) or the browser. Only ready languages are offered. */
export type LanguageSetting = 'auto' | Locale;

/** Each language in its own words, so people find theirs whatever language the page is in. Never translated. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  tr: 'Türkçe',
  es: 'Español',
  'pt-BR': 'Português (Brasil)',
  de: 'Deutsch',
  fr: 'Français',
  ru: 'Русский',
};

/** A choice the setting can hold; a language that isn't ready (or no longer is) is not, so it falls back to Auto. */
export function isLanguageSetting(value: unknown): value is LanguageSetting {
  if (value === 'auto') return true;
  const locale = typeof value === 'string' ? matchLocale(value) : null;
  return locale !== null && locale === value && isReadyLocale(locale);
}

/**
 * The language to show. A dev override (`?lang=de`, dev builds only) wins, then a chosen language; Auto
 * takes Discord's language when it's ready (inside the Activity), then the browser's preferred languages
 * in order, then English.
 */
export function resolveLocale({
  override = null,
  setting,
  discord,
  browser,
}: {
  override?: Locale | null;
  setting: LanguageSetting;
  discord: string | null;
  browser: readonly string[];
}): Locale {
  if (override) return override;
  if (setting !== 'auto') return setting;
  const discordLocale = detectLocale(discord);
  if (discordLocale) return discordLocale;
  for (const tag of browser) {
    const locale = detectLocale(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}
