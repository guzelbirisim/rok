// `npm run i18n:check`: every catalog of every language is up to date with the code, the ready languages
// (`READY_LOCALES` in packages/shared/src/i18n.ts) have every translation, and no message is translated two
// ways in catalogs that load into one map. Languages still being translated may miss some: the page shows
// those in English and doesn't offer the language yet.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { parsePo } from 'pofile-ts';
import { LOCALES, READY_LOCALES } from '../packages/shared/src/i18n.ts';

const cli = join(dirname(createRequire(import.meta.url).resolve('@lingui/cli')), 'lingui.js');
const lingui = (...args) => spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' }).status ?? 1;

const root = join(import.meta.dirname, '..');
/**
 * Catalogs whose areas merge into one map at runtime: the website's (`lib/i18n/catalogs.ts`, keyed by message
 * and context) and the server's (`i18n/index.ts`, keyed by message alone). Within each, a message must read the
 * same in every area, or one area's translation shows everywhere.
 */
const RUNTIMES = [
  { name: 'web', dir: 'apps/web/src/locales', key: (item) => `${item.msgctxt ?? ''}\u0004${item.msgid}` },
  { name: 'server', dir: 'apps/server/src/i18n/locales', key: (item) => item.msgid },
];

/** Messages translated differently in two areas of one runtime, one line each. */
function conflicts() {
  const lines = [];
  for (const runtime of RUNTIMES) {
    const dir = join(root, runtime.dir);
    const areas = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const locale of LOCALES.filter((l) => l !== 'en')) {
      const seen = new Map();
      for (const area of areas) {
        const po = parsePo(readFileSync(join(dir, area.name, `${locale}.po`), 'utf8'));
        for (const item of po.items) {
          const msgstr = item.msgstr.join('\n');
          if (item.obsolete || !msgstr) continue;
          const key = runtime.key(item);
          const byArea = seen.get(key) ?? seen.set(key, { item, areas: new Map() }).get(key);
          byArea.areas.set(area.name, msgstr);
        }
      }
      for (const { item, areas: byArea } of seen.values()) {
        if (new Set(byArea.values()).size < 2) continue;
        const context = item.msgctxt ? ` (context "${item.msgctxt}")` : '';
        const translations = [...byArea].map(([area, msgstr]) => `${area}: ${JSON.stringify(msgstr)}`).join(', ');
        lines.push(`${runtime.name} ${locale} ${JSON.stringify(item.msgid)}${context}: ${translations}`);
      }
    }
  }
  return lines;
}

let status = lingui('check', 'sync') || lingui('check', 'missing', '--mode', 'catalog', '--locale', READY_LOCALES.join(','));
const found = conflicts();
if (found.length) {
  console.error(
    `\n${found.length} message(s) translated differently in two areas. Give one a context (see AGENTS.md, "Translate text") or use the same translation:\n${found.join('\n')}`,
  );
  status ||= 1;
}
process.exit(status);
