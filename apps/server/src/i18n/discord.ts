import { DEFAULT_LOCALE, detectLocale, type Locale } from '@rok/shared';

/**
 * The two languages a Discord interaction carries: `locale` is the language the user picked in their
 * Discord client; `guild_locale` is the server's preferred language (only in servers). Non-Community
 * servers can't change theirs, so it often says en-US even when everyone speaks something else.
 */
export interface InteractionLocales {
  locale?: string | null;
  guild_locale?: string | null;
}

/** For text only this user sees (ephemeral replies, DMs): their Discord language, else the server's, else English. */
export function userLocale(interaction: InteractionLocales): Locale {
  return detectLocale(interaction.locale) ?? detectLocale(interaction.guild_locale) ?? DEFAULT_LOCALE;
}

/**
 * For text everyone in the channel sees (cards, summaries, recap images): the server's language, else the
 * language of the person who launched (DMs and group DMs have no server), else English.
 */
export function channelLocale(interaction: InteractionLocales): Locale {
  return detectLocale(interaction.guild_locale) ?? detectLocale(interaction.locale) ?? DEFAULT_LOCALE;
}
