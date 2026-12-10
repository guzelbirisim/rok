// `npm run i18n:extract -- <area>`: updates one area's catalogs (see lingui.config.ts); no area updates all.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { AREA_NAMES } from '../lingui.config.ts';

const [area] = process.argv.slice(2);
if (area && !AREA_NAMES.includes(area)) {
  console.error(`Unknown translation area "${area}". Areas: ${AREA_NAMES.join(', ')}`);
  process.exit(1);
}
const cli = join(dirname(createRequire(import.meta.url).resolve('@lingui/cli')), 'lingui.js');
const env = area ? { ...process.env, LINGUI_AREA: area } : process.env;
// Twice: with `orderBy: 'message'`, a new message is sorted by its empty translation on the first pass and by
// its filled-in English on the next, so one pass leaves the catalogs out of sync with `i18n:check`.
for (let pass = 0; pass < 2; pass++) {
  const { status } = spawnSync(process.execPath, [cli, 'extract', '--clean'], { stdio: pass ? 'ignore' : 'inherit', env });
  if (status !== 0) process.exit(status ?? 1);
}
