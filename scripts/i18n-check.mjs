// `npm run i18n:check`: every catalog of every language is up to date with the code, and the ready languages
// (`READY_LOCALES` in packages/shared/src/i18n.ts) have every translation. Languages still being translated
// may miss some: the page shows those in English and doesn't offer the language yet.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { READY_LOCALES } from '../packages/shared/src/i18n.ts';

const cli = join(dirname(createRequire(import.meta.url).resolve('@lingui/cli')), 'lingui.js');
const lingui = (...args) => spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' }).status ?? 1;

const status = lingui('check', 'sync') || lingui('check', 'missing', '--mode', 'catalog', '--locale', READY_LOCALES.join(','));
process.exit(status);
