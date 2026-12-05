// Zod-free: the web shell imports these values at startup.

/** Languages Rok speaks. English is the source language: the text in the code is English. */
export const LOCALES = ['en', 'tr'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** The supported language of a BCP 47 tag (`tr-TR` → `tr`, `en-GB` → `en`), or null when Rok doesn't speak it. */
export function matchLocale(tag: string | null | undefined): Locale | null {
  const primary = tag?.trim().split(/[-_]/)[0]?.toLowerCase();
  return (LOCALES as readonly string[]).includes(primary ?? '') ? (primary as Locale) : null;
}

/**
 * The best supported language for an `Accept-Language` header (`tr-TR,tr;q=0.9,en;q=0.8`), by quality,
 * then order. English when nothing matches or the header is missing.
 */
export function negotiateLocale(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  let best: { locale: Locale; q: number } | null = null;
  for (const part of header.split(',')) {
    const [tag, ...params] = part.split(';');
    const locale = matchLocale(tag);
    if (!locale) continue;
    const qParam = params.find((p) => p.trim().startsWith('q='));
    const q = qParam ? Number(qParam.trim().slice(2)) : 1;
    if (Number.isFinite(q) && q > 0 && (!best || q > best.q)) best = { locale, q };
  }
  return best?.locale ?? DEFAULT_LOCALE;
}
