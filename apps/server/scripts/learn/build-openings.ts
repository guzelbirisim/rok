/**
 * Builds the opening data from two CC0 sources:
 *
 * 1. lichess-org/chess-openings (`a.tsv` to `e.tsv`, columns eco, name, pgn):
 *    - src/modules/openings/content/data/lines.json: every named line in UCI (names, book, "Popular here" labels);
 *    - apps/web/src/lib/openings/openings.json: the web's name-by-position table (same rows, same rule:
 *      the first line in file order names a position). This replaces the old apps/web build script.
 * 2. A Lichess monthly standard game file (pzstd, streamed and stopped early): how often players rated 1800+
 *    chose each move in every course position -> src/modules/openings/content/data/courses.json.
 *
 * It then checks every course's own moves with Stockfish at depth 18 and fails if one loses 8 win% or more.
 *
 * Run: cd apps/server && npx tsx scripts/learn/build-openings.ts [--month 2026-11] [--games 150000]
 *        [--games-file path.pgn.zst] [--depth 18] [--threads 4] [--lines-only]
 */
import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { moveToUci, START_FEN, sideOf, toWhiteEval, winPercentFor } from '@rok/rules';
import { Chess } from 'chess.js';
import { EnginePool } from '../../src/engine/pool';
import { courses } from '../../src/modules/openings/courses';
import { epdOf, LINES_FILE, type LinesFile, POPULAR_FILE, type PopularFile, parseOpeningsTsv } from '../../src/modules/openings/lines';
import { zstdLines } from './zstdFrames';

const OPENINGS_BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';
const WEB_BOOK = new URL('../../../web/src/lib/openings/openings.json', import.meta.url);
const NOTICE = new URL('../../src/modules/openings/content/data/NOTICE.txt', import.meta.url);
const MIN_RATING = 1800;
/** Moves kept per position: the course move plus the top alternatives. */
const TOP_MOVES = 6;
/** A course move that gives away this much win% fails the build (spec). */
const MAX_DROP = 8;

const { values: args } = parseArgs({
  options: {
    month: { type: 'string' },
    games: { type: 'string', default: '150000' },
    'games-file': { type: 'string' },
    depth: { type: 'string', default: '18' },
    threads: { type: 'string', default: String(Math.max(1, Math.min(4, availableParallelism() - 1))) },
    /** Rebuild only the two name files (no game sample, no engine check). */
    'lines-only': { type: 'boolean', default: false },
  },
});

function lastMonth(): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

// 1. Named lines.
const lines: LinesFile['lines'] = [];
const webBook: Record<string, [string, string]> = {};
for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const res = await fetch(`${OPENINGS_BASE}${file}.tsv`);
  if (!res.ok) throw new Error(`${file}.tsv: HTTP ${res.status}`);
  for (const { eco, name, pgn } of parseOpeningsTsv(await res.text())) {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const uci = chess.history({ verbose: true }).map(moveToUci);
    const epd = epdOf(chess.fen());
    lines.push([eco, name, uci.join(' '), epd]);
    webBook[epd] ??= [eco, name];
  }
}
const linesOut: LinesFile = {
  source: 'https://github.com/lichess-org/chess-openings (a.tsv to e.tsv)',
  license: 'CC0 1.0',
  lines,
};
fs.writeFileSync(LINES_FILE, `${JSON.stringify(linesOut)}\n`);
const sortedWeb = Object.fromEntries(Object.entries(webBook).sort(([a], [b]) => (a < b ? -1 : 1)));
fs.writeFileSync(WEB_BOOK, `${JSON.stringify(sortedWeb)}\n`);
console.log(`${lines.length} named lines, ${Object.keys(sortedWeb).length} named positions`);
if (args['lines-only']) process.exit(0);

// 2. "Popular here" from the game sample.
const coursePositions = new Set<string>();
for (const course of courses().values()) for (const step of course.steps) coursePositions.add(step.epd);
const maxPlies = Math.max(...[...courses().values()].map((c) => c.steps.length));
const counts = new Map<string, Map<string, number>>();

function countGame(movetext: string): void {
  const sans = movetext
    .replace(/\{[^}]*\}/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
  const chess = new Chess(START_FEN);
  for (const san of sans.slice(0, maxPlies)) {
    const epd = epdOf(chess.fen());
    // Course positions are all reached from the start, so a game that leaves them never comes back.
    if (!coursePositions.has(epd)) return;
    let uci: string;
    try {
      uci = moveToUci(chess.move(san));
    } catch {
      return;
    }
    const here = counts.get(epd) ?? new Map<string, number>();
    here.set(uci, (here.get(uci) ?? 0) + 1);
    counts.set(epd, here);
  }
}

const month = args.month ?? lastMonth();
const gamesUrl = `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`;
const wanted = Number(args.games);
let sampled = 0;
let headers: Record<string, string> = {};
const controller = new AbortController();
const source: AsyncIterable<Uint8Array> = args['games-file']
  ? fs.createReadStream(args['games-file'])
  : await (async () => {
      const res = await fetch(gamesUrl, { signal: controller.signal });
      if (!res.ok || !res.body) throw new Error(`${gamesUrl}: HTTP ${res.status}`);
      return res.body;
    })();
const started = Date.now();
for await (const line of zstdLines(source)) {
  if (line.startsWith('[')) {
    const m = /^\[(\w+) "(.*)"\]$/.exec(line);
    if (m) headers[m[1] as string] = m[2] as string;
    continue;
  }
  if (!line.trim()) continue;
  const rated = Number(headers.WhiteElo) >= MIN_RATING && Number(headers.BlackElo) >= MIN_RATING;
  const bullet = /bullet/i.test(headers.Event ?? '');
  headers = {};
  if (!rated || bullet) continue;
  countGame(line);
  if (++sampled % 20000 === 0) console.log(`${sampled} games sampled (${Math.round((Date.now() - started) / 1000)} s)`);
  if (sampled >= wanted) break;
}
controller.abort();

const positions: PopularFile['positions'] = {};
for (const epd of [...coursePositions].sort()) {
  const here = counts.get(epd);
  if (!here) continue;
  const moves = [...here.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const courseMoves = new Set([...courses().values()].flatMap((c) => c.steps.filter((s) => s.epd === epd).map((s) => s.uci)));
  // Keep the top moves, plus any course move that isn't among them.
  const kept = moves.filter(([uci], i) => i < TOP_MOVES || courseMoves.has(uci));
  positions[epd] = { n: moves.reduce((sum, [, c]) => sum + c, 0), moves: kept };
}
const popularOut: PopularFile = {
  source: `${gamesUrl} (first ${sampled} non-bullet games with both players rated ${MIN_RATING}+)`,
  license: 'CC0 1.0',
  games: sampled,
  minRating: MIN_RATING,
  positions,
};
fs.writeFileSync(POPULAR_FILE, `${JSON.stringify(popularOut)}\n`);
console.log(`${sampled} games, ${Object.keys(positions).length} of ${coursePositions.size} course positions seen`);

// 3. Stockfish check of every own course move.
const depth = Number(args.depth);
// Every check is queued at once, so the queue must hold them all; waits are long on purpose.
const engine = new EnginePool({ size: Number(args.threads), maxQueued: 1000, maxWaitMs: 60 * 60_000, searchGraceMs: 5 * 60_000 });
const failures: string[] = [];
try {
  const checks = [...courses().values()].flatMap((course) => course.steps.filter((s) => s.own).map((step) => ({ course, step })));
  await Promise.all(
    checks.map(async ({ course, step }) => {
      const owner = `${course.source.id}:${step.ply}`;
      const side = sideOf(step.fen.split(' ')[1] as 'w' | 'b');
      const best = await engine.search({ fen: step.fen, depth }, { owner });
      const top = best.lines[0];
      if (!top || best.bestmove === step.uci) return;
      const after = await engine.search({ fen: step.fen, moves: [step.uci], depth }, { owner });
      const reply = after.lines[0];
      if (!reply) return;
      const bestWin = winPercentFor(toWhiteEval(top.score, side), side);
      const playedWin = winPercentFor(toWhiteEval(reply.score, side === 'white' ? 'black' : 'white'), side);
      const drop = bestWin - playedWin;
      if (drop >= MAX_DROP)
        failures.push(`${course.source.id} ${step.number}${step.san}: loses ${drop.toFixed(1)} win% (best ${best.bestmove})`);
    }),
  );
} finally {
  await engine.close();
}

fs.writeFileSync(
  NOTICE,
  [
    'lines.json: lichess-org/chess-openings, https://github.com/lichess-org/chess-openings',
    '  "As a collection of facts, this data set is in the public domain", released under CC0 1.0',
    '  (https://creativecommons.org/publicdomain/zero/1.0/).',
    `courses.json: move counts from the Lichess open database, ${gamesUrl},`,
    `  ${sampled} games with both players rated ${MIN_RATING}+. "Database exports are released under the`,
    '  Creative Commons CC0 license" (https://database.lichess.org/).',
    'Built by apps/server/scripts/learn/build-openings.ts. The course lines and explanations in ../courses.ts are our own.',
    '',
  ].join('\n'),
);

if (failures.length) {
  console.error(`Course moves that Stockfish rejects:\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('Every course move passed the Stockfish check.');
