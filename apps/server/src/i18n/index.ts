import { readdirSync, readFileSync } from 'node:fs';
import { type I18n, type Messages, setupI18n, type Values } from '@lingui/core';
import { compileMessage } from '@lingui/message-utils/compileMessage';
import { DEFAULT_LOCALE, type Locale } from '@rok/shared';
import { type TRPC_ERROR_CODE_KEY, TRPCError } from '@trpc/server';
import { parsePo } from 'pofile-ts';

// Server text players read (error messages, Discord cards, recap images, Learn content) is written in English
// in the code and translated from `locales/<area>/<lang>.po` (see AGENTS.md, "Translate text"). The English
// text is the message id, so English needs no catalog and a missing translation falls back to English.

const instances = new Map<Locale, I18n>();

/**
 * A Lingui instance for one language. Its `i18n._('…')` calls with literal text are what
 * `npm run i18n:extract` collects, so call it on a variable named `i18n`:
 * `const i18n = i18nFor(locale); i18n._('Your move, {name}!', { name })`.
 */
export function i18nFor(locale: Locale): I18n {
  let i18n = instances.get(locale);
  if (!i18n) {
    i18n = setupI18n({ locale, messages: { [locale]: loadCatalog(locale) } });
    // Compiles the English source text (and anything not translated yet) on use.
    i18n.setMessagesCompiler(compileMessage);
    instances.set(locale, i18n);
  }
  return i18n;
}

/** Reads a language's .po files (one per area): translated entries only, keyed by their English text. */
export function loadCatalog(locale: Locale): Messages {
  if (locale === DEFAULT_LOCALE) return {};
  const root = new URL('./locales/', import.meta.url);
  const messages: Messages = {};
  for (const area of readdirSync(root, { withFileTypes: true })) {
    if (!area.isDirectory()) continue;
    const po = parsePo(readFileSync(new URL(`${area.name}/${locale}.po`, root), 'utf8'));
    for (const item of po.items) {
      const translation = item.msgstr[0];
      if (!item.obsolete && translation) messages[item.msgid] = compileMessage(translation);
    }
  }
  return messages;
}

// An error the player reads, sent in their language by the tRPC error formatter. Write the text in English
// with an i18n comment in front so extraction finds it:
//   throw new UserError('NOT_FOUND', /*i18n*/ 'That game is gone.');
// `message` stays English, for logs and tests. `cause` keeps the underlying failure for the server log.
export class UserError extends TRPCError {
  readonly text: string;
  readonly values: Values | undefined;

  constructor(code: TRPC_ERROR_CODE_KEY, text: string, values?: Values, options?: { cause?: unknown }) {
    super({ code, message: i18nFor(DEFAULT_LOCALE)._(text, values), cause: options?.cause });
    this.text = text;
    this.values = values;
  }

  /** The message in `locale`. */
  localized(locale: Locale): string {
    return i18nFor(locale)._(this.text, this.values);
  }
}
