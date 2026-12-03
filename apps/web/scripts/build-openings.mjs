// Builds src/lib/openings/openings.json from the Lichess opening list (CC0,
// https://github.com/lichess-org/chess-openings). Run once with `npm run openings -w @chessdc/web`
// and commit the output; the app never fetches it at runtime.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'openings', 'openings.json');

/** Same key as epd() in src/lib/openings/openings.ts: FEN without the move counters. */
const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');

const book = {};
let lines = 0;
for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const res = await fetch(`${BASE}${file}.tsv`);
  if (!res.ok) throw new Error(`${file}.tsv: HTTP ${res.status}`);
  const rows = (await res.text()).trim().split('\n');
  const header = rows.shift()?.split('\t') ?? [];
  const col = (name) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`${file}.tsv has no "${name}" column`);
    return i;
  };
  const [ecoCol, nameCol, pgnCol] = [col('eco'), col('name'), col('pgn')];
  for (const row of rows) {
    const cells = row.split('\t');
    const chess = new Chess();
    chess.loadPgn(cells[pgnCol]);
    const key = epd(chess.fen());
    // A few lines transpose into an earlier position; the first one in file order wins.
    book[key] ??= [cells[ecoCol], cells[nameCol]];
    lines++;
  }
}

const sorted = Object.fromEntries(Object.entries(book).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(out, `${JSON.stringify(sorted)}\n`);
console.log(`${lines} lines, ${Object.keys(sorted).length} positions -> ${out}`);
