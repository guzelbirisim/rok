import { readFileSync } from 'node:fs';
import type { CompiledMessage } from '@lingui/message-utils/compileMessage';
import { compileMessage } from '@lingui/message-utils/compileMessage';
import { parsePo } from 'pofile-ts';
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';

/** Lingui's compiler may split text into several strings; joining neighbours makes the two comparable. */
function normalize(compiled: CompiledMessage): unknown {
  const out: unknown[] = [];
  for (const token of compiled) {
    if (typeof token === 'string' && typeof out.at(-1) === 'string') out[out.length - 1] += token;
    else if (typeof token === 'string') out.push(token);
    else {
      const [name, type, format] = token;
      if (format && typeof format === 'object') {
        const { offset, ...cases } = format as Record<string, CompiledMessage> & { offset?: number };
        const normalized = Object.fromEntries(Object.entries(cases).map(([key, value]) => [key, normalize(value)]));
        out.push([name, type, { offset, ...normalized }]);
      } else out.push(token);
    }
  }
  return out;
}

const CASES = [
  'Plain text',
  'Hello {name}!',
  "Don't stop, it's fine",
  "It''s '{name}' and x '{' y",
  "a '#' b",
  '{count, plural, one {# game} other {# games}}',
  "{count, plural, one {'#' one} other {#}}",
  '{n, plural, offset:1 =0 {nobody} one {just you} other {you and # more}}',
  '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}',
  '{color, select, white {White} black {Black} other {Someone}}',
  '{n, plural, one {{side, select, white {# white} other {# black}}} other {many}}',
  '{when, number}',
  '{amount, number, percent}',
  '<0>Tap</0> to play, {name}',
  'Stray } brace',
  '{ name }',
];

const CATALOGS = [
  '../../locales/en.po',
  '../../locales/tr.po',
  '../../../../server/src/i18n/locales/en.po',
  '../../../../server/src/i18n/locales/tr.po',
];

function catalogMessages(): string[] {
  return CATALOGS.flatMap((path) =>
    parsePo(readFileSync(new URL(path, import.meta.url), 'utf8')).items.flatMap((item) => [item.msgid, ...item.msgstr]),
  ).filter(Boolean);
}

describe('compileSource', () => {
  it.each(CASES)('matches Lingui for %s', (message) => {
    expect(normalize(compileSource(message))).toEqual(normalize(compileMessage(message)));
  });

  it('matches Lingui for every message in the catalogs', () => {
    const messages = catalogMessages();
    expect(messages.length).toBeGreaterThan(40);
    for (const message of messages) expect(normalize(compileSource(message)), message).toEqual(normalize(compileMessage(message)));
  });
});
