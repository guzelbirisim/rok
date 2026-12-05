import { DEFAULT_LOCALE, LOCALES, type Locale, matchLocale } from '@rok/shared';

/** The Language setting: Auto follows Discord (inside the Activity) or the browser. */
export const LANGUAGE_SETTINGS = ['auto', ...LOCALES] as const;
export type LanguageSetting = (typeof LANGUAGE_SETTINGS)[number];

/** Each language in its own words, so people find theirs whatever language the page is in. Never translated. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', tr: 'Türkçe' };

export function isLanguageSetting(value: unknown): value is LanguageSetting {
  return typeof value === 'string' && (LANGUAGE_SETTINGS as readonly string[]).includes(value);
}

/**
 * The language to show. A chosen language wins; Auto takes Discord's language when known (inside the
 * Activity), then the browser's preferred languages in order, then English.
 */
export function resolveLocale({
  setting,
  discord,
  browser,
}: {
  setting: LanguageSetting;
  discord: string | null;
  browser: readonly string[];
}): Locale {
  if (setting !== 'auto') return setting;
  const discordLocale = matchLocale(discord);
  if (discordLocale) return discordLocale;
  for (const tag of browser) {
    const locale = matchLocale(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}
