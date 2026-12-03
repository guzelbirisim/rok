// Copies the single-threaded Stockfish build into public/engine so it is served from our
// own origin (Discord's iframe blocks other origins and has no SharedArrayBuffer for threads).
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgDir = dirname(createRequire(import.meta.url).resolve('stockfish/package.json'));
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'engine');
const files = [
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  ['Copying.txt', 'Copying.txt'],
];

mkdirSync(outDir, { recursive: true });
for (const [from, to] of files) copyFileSync(join(pkgDir, from), join(outDir, to));
console.log(`Copied Stockfish to ${outDir}`);
