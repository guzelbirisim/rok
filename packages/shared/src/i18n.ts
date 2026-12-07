// Zod-free: the web shell imports these values at startup, and lingui.config.ts reads them.

/**
 * Languages Rok has catalogs for. English is the source language: the text in the code is English.
 * Discord's codes map onto these: es-ES and es-419 → es, pt-BR → pt-BR.
 */
export const LOCALES = ['en', 'tr', 'es', 'pt-BR', 'de', 'fr', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/**
 * Languages translated well enough to show. Only these appear in the Language setting, get picked from
 * Discord or the browser, and must have every translation (`npm run i18n:check`). The others stay
 * English until their catalogs are translated (AGENTS.md, "Add a language").
 */
export const READY_LOCALES: readonly Locale[] = ['en', 'tr', 'es', 'pt-BR', 'de', 'fr', 'ru'];

/** Each locale by its language subtag; `pt` is Brazilian Portuguese, the Portuguese Discord offers. */
const BY_LANGUAGE = new Map<string, Locale>(LOCALES.map((locale) => [locale.split('-')[0] as string, locale]));

export function isReadyLocale(locale: Locale): boolean {
  return READY_LOCALES.includes(locale);
}

/**
 * The locale of a BCP 47 tag (`tr-TR` → `tr`, `es-419` → `es`, `pt-PT` → `pt-BR`), or null when Rok has no
 * catalog for it. For tags Rok itself sent (the page's language, a stored card); a language a person's
 * Discord or browser asks for goes through `detectLocale`.
 */
export function matchLocale(tag: string | null | undefined): Locale | null {
  const language = tag?.trim().split(/[-_]/)[0]?.toLowerCase();
  return (language && BY_LANGUAGE.get(language)) || null;
}

/** Like `matchLocale`, for a language from Discord or the browser: null unless the locale is ready. */
export function detectLocale(tag: string | null | undefined): Locale | null {
  const locale = matchLocale(tag);
  return locale && isReadyLocale(locale) ? locale : null;
}

/**
 * The best ready language for an `Accept-Language` header (`tr-TR,tr;q=0.9,en;q=0.8`), by quality,
 * then order. English when nothing matches or the header is missing.
 */
export function negotiateLocale(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  let best: { locale: Locale; q: number } | null = null;
  for (const part of header.split(',')) {
    const [tag, ...params] = part.split(';');
    const locale = detectLocale(tag);
    if (!locale) continue;
    const qParam = params.find((p) => p.trim().startsWith('q='));
    const q = qParam ? Number(qParam.trim().slice(2)) : 1;
    if (Number.isFinite(q) && q > 0 && (!best || q > best.q)) best = { locale, q };
  }
  return best?.locale ?? DEFAULT_LOCALE;
}
