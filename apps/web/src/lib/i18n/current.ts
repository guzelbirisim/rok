// Type imports only: the tRPC client reads this, and lib/i18n/index.ts imports the tRPC client (through discord.ts).
import type { Locale } from '@rok/shared';

let active: Locale = 'en';

/** The page's chosen language (its catalog may still be loading); sent with every API request so server text matches. */
export function activeLocale(): Locale {
  return active;
}

export function setActiveLocale(locale: Locale): void {
  active = locale;
}
