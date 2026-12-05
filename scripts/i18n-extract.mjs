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
const { status } = spawnSync(process.execPath, [cli, 'extract', '--clean'], { stdio: 'inherit', env });
process.exit(status ?? 1);
