import { defineConfig } from '@lingui/cli';
import { formatter } from '@lingui/format-po';
import { LOCALES } from './packages/shared/src/i18n.ts';

/**
 * Translations (see AGENTS.md, "Translate text"). English is the source language: the English text in the
 * code is the message, so English needs no catalog. Each area has its own catalog, one .po file per language,
 * so people working on different areas never edit the same file. `npm run i18n:extract -- <area>` updates
 * one area (it sets LINGUI_AREA); without an area, and for `npm run i18n:check`, every area. Every language
 * in `LOCALES` gets a catalog; `npm run i18n:check` wants every translation only for `READY_LOCALES`.
 */

const WEB = 'apps/web/src';
const SERVER = 'apps/server/src';

/** Web areas by folder. The shell catalog takes every file no other area claims. */
const WEB_AREAS: Record<string, string[]> = {
  play: [
    'features/play',
    'features/hub',
    'features/friends',
    'features/safety',
    'features/session',
    'features/watch',
    'features/tournaments',
    'features/reactions',
    'features/modes/standard',
    'features/modes/simul',
    'features/modes/shared',
  ],
  teams: ['features/modes/bughouse', 'features/modes/handbrain', 'features/modes/fourplayer'],
  chaos: ['features/chaos', 'features/modes/chaos', 'features/modes/chaosffa'],
  solo: [
    'features/daily',
    'features/computer',
    'features/review',
    'features/games',
    'features/replay',
    'features/profile',
    'features/rating',
    'features/leaderboard',
    'features/settings',
    'features/legal',
    'features/room',
  ],
  learn: ['features/learn'],
};

/** Server Learn content (lessons, courses, traps, theory, exercises); `messages` takes everything else. */
const SERVER_CONTENT = ['school', 'learn', 'endgames', 'exercises', 'openings', 'coach', 'puzzles'].map((m) => `modules/${m}`);
/** Learn labels shared by server and website (unit and lesson titles, skills, puzzle themes). */
const SHARED_LEARN = '<rootDir>/packages/shared/src/learn';
/** Shared files a website area translates too: the release notes, with the Settings screen that shows them. */
const SHARED_IN_WEB: Record<string, string[]> = { solo: ['<rootDir>/packages/shared/src/changelog.ts'] };

const TESTS = ['**/*.test.ts', '**/*.test.tsx'];
const under = (root: string, dirs: string[]) => dirs.map((dir) => `<rootDir>/${root}/${dir}`);
const below = (root: string, dirs: string[]) => dirs.map((dir) => `<rootDir>/${root}/${dir}/**`);

const AREAS = {
  ...Object.fromEntries(
    Object.entries(WEB_AREAS).map(([area, dirs]) => [
      area,
      {
        path: `<rootDir>/${WEB}/locales/${area}/{locale}`,
        include: [...under(WEB, dirs), ...(SHARED_IN_WEB[area] ?? [])],
        exclude: TESTS,
      },
    ]),
  ),
  shell: {
    path: `<rootDir>/${WEB}/locales/shell/{locale}`,
    include: [`<rootDir>/${WEB}`],
    exclude: [...TESTS, ...below(WEB, Object.values(WEB_AREAS).flat())],
  },
  messages: {
    path: `<rootDir>/${SERVER}/i18n/locales/messages/{locale}`,
    include: [`<rootDir>/${SERVER}`],
    exclude: [...TESTS, ...below(SERVER, SERVER_CONTENT)],
  },
  content: {
    path: `<rootDir>/${SERVER}/i18n/locales/content/{locale}`,
    include: [...under(SERVER, SERVER_CONTENT), SHARED_LEARN],
    exclude: TESTS,
  },
  // Learn labels in packages/shared that the website reads directly (the server's copy is in `content`).
  learndata: { path: `<rootDir>/${WEB}/locales/learndata/{locale}`, include: [SHARED_LEARN], exclude: TESTS },
};

/** Every area's name, for `npm run i18n:extract -- <area>`. */
export const AREA_NAMES = Object.keys(AREAS);

const area = process.env.LINGUI_AREA;
if (area && !(area in AREAS)) throw new Error(`Unknown translation area "${area}". Areas: ${AREA_NAMES.join(', ')}`);

export default defineConfig({
  sourceLocale: 'en',
  locales: [...LOCALES],
  catalogs: area ? [AREAS[area as keyof typeof AREAS]] : Object.values(AREAS),
  // Line numbers churn on every edit; file names are enough to find a message.
  format: formatter({ lineNumbers: false }),
  orderBy: 'message',
});
