import { defineConfig } from '@lingui/cli';
import { formatter } from '@lingui/format-po';

/**
 * Translations (see AGENTS.md, "Translations"). English is the source language: the English text in the
 * code is the message, so there is no English catalog to maintain. Every other language has one .po file
 * for the website and one for the server.
 */
export default defineConfig({
  sourceLocale: 'en',
  locales: ['en', 'tr'],
  catalogs: [
    { path: '<rootDir>/apps/web/src/locales/{locale}', include: ['<rootDir>/apps/web/src'], exclude: ['**/*.test.ts'] },
    { path: '<rootDir>/apps/server/src/i18n/locales/{locale}', include: ['<rootDir>/apps/server/src'], exclude: ['**/*.test.ts'] },
  ],
  // Line numbers churn on every edit; file names are enough to find a message.
  format: formatter({ lineNumbers: false }),
  orderBy: 'message',
});
