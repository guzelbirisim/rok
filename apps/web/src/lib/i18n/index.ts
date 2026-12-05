import { i18n } from '@lingui/core';
import { isDiscord, loadDiscordSdk } from '@/lib/discord';
import { queryClient } from '@/lib/trpc';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { loadCatalog } from './catalogs';
import { cachedCompiler, compileSource } from './compile';
import { activeLocale, setActiveLocale } from './current';
import { resolveLocale } from './locale';

let discordLocale: string | null = null;
let latest = 0;
let started = false;

/**
 * Picks the page language from the Language setting, Discord and the browser, and keeps it current.
 * English shows at once (its text is in the code); another language switches in when its catalog arrives,
 * without a reload. Call once, before the first render.
 */
export function startI18n(): void {
  i18n.setMessagesCompiler(cachedCompiler(compileSource));
  i18n.loadAndActivate({ locale: 'en', messages: {} });
  void apply();
  useSettings.subscribe((state, prev) => {
    if (state.language !== prev.language) void apply();
  });
  // Discord tells the Activity its language only after sign-in (the call needs the identify scope).
  if (isDiscord) {
    const stop = useSession.subscribe(({ status }) => {
      if (status !== 'signedIn') return;
      stop();
      loadDiscordSdk()
        .then((sdk) => sdk.commands.userSettingsGetLocale())
        .then(({ locale }) => {
          discordLocale = locale;
          return apply();
        })
        .catch((err: unknown) => console.warn('Discord language unavailable', err));
    });
  }
}

async function apply(): Promise<void> {
  const locale = resolveLocale({ setting: useSettings.getState().language, discord: discordLocale, browser: navigator.languages });
  const request = ++latest;
  // Requests made while the catalog downloads (sign-in at startup) already ask the server for this language.
  const previous = activeLocale();
  setActiveLocale(locale);
  // Server text already fetched (errors, lesson content) is in the old language: fetch it again.
  if (started && locale !== previous) void queryClient.invalidateQueries();
  started = true;
  try {
    const messages = await loadCatalog(locale);
    // A newer choice may have finished first; the last one wins.
    if (request !== latest || locale === i18n.locale) return;
    i18n.loadAndActivate({ locale, messages });
    document.documentElement.lang = locale;
  } catch (err) {
    console.warn(`Couldn't load the ${locale} translations`, err);
  }
}
