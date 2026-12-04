/**
 * Builds src/modules/puzzles/content/data/puzzles.json.gz, the Learn puzzle library, from the Lichess
 * puzzle database (CC0, https://database.lichess.org/#puzzles).
 *
 * Streams the pzstd file frame by frame (see zstdFrames.ts), keeps well-tested puzzles (rating deviation
 * 90 or less, popularity 85 or more, 1,000 plays or more) and selects the top 100 per theme and 100-point
 * rating band from 400 to 2400, by popularity, then plays, then id. A puzzle picked for several buckets is
 * stored once with all its library themes. Every solution is replayed with chess.js; failures are dropped.
 *
 * Run: cd apps/server && npx tsx scripts/learn/build-puzzles.ts [--file lichess_db_puzzle.csv.zst]
 */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import zlib from 'node:zlib';
import { LIBRARY_THEMES } from '@rok/shared';
import { Chess } from 'chess.js';
import { zstdLines } from './zstdFrames';

export const SOURCE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const OUT_DIR = fileURLToPath(new URL('../../src/modules/puzzles/content/data/', import.meta.url));
export const LIBRARY_FILE = 'puzzles.json.gz';
const MAX_GZIP_BYTES = 2 * 1024 * 1024;

export const SELECTION = {
  maxDeviation: 90,
  minPopularity: 85,
  minPlays: 1000,
  minRating: 400,
  maxRating: 2400,
  band: 100,
  perBucket: 100,
} as const;

/** One CSV row, already filtered to the fields the library needs. */
export interface PuzzleRow {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  deviation: number;
  popularity: number;
  plays: number;
  /** Library themes only. */
  themes: string[];
}

/** The committed file: rows as `[id, fen, moves, rating, themes]` with space-separated moves and themes. */
export interface LibraryFile {
  source: string;
  license: string;
  puzzles: [string, string, string, number, string][];
}

const LIBRARY = new Set<string>(LIBRARY_THEMES);

/**
 * Parses `PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags[,DailyDate]`.
 * Null for the header, blank lines and rows with none of the library themes. No field contains a comma.
 */
export function parsePuzzleRow(line: string): PuzzleRow | null {
  const f = line.split(',');
  if (f.length < 8 || f[0] === 'PuzzleId') return null;
  const themes = (f[7] ?? '').split(' ').filter((t) => LIBRARY.has(t));
  if (themes.length === 0) return null;
  const rating = Number(f[3]);
  const deviation = Number(f[4]);
  const popularity = Number(f[5]);
  const plays = Number(f[6]);
  if (![rating, deviation, popularity, plays].every(Number.isFinite)) return null;
  return { id: f[0]!, fen: f[1]!, moves: f[2]!.split(' '), rating, deviation, popularity, plays, themes };
}

export function qualifies(row: PuzzleRow): boolean {
  const s = SELECTION;
  return (
    row.deviation <= s.maxDeviation &&
    row.popularity >= s.minPopularity &&
    row.plays >= s.minPlays &&
    row.rating >= s.minRating &&
    row.rating < s.maxRating
  );
}

const better = (a: PuzzleRow, b: PuzzleRow) => b.popularity - a.popularity || b.plays - a.plays || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Whether the solution replays legally (the setup move, then the player's line). */
export function replays(row: Pick<PuzzleRow, 'fen' | 'moves'>): boolean {
  if (row.moves.length < 2 || row.moves.length % 2 !== 0) return false;
  try {
    const chess = new Chess(row.fen);
    for (const uci of row.moves) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps the best rows per theme and rating band while streaming. Buckets hold a margin above
 * `perBucket` so rows that fail the replay check can be replaced at the end.
 */
export class BucketSelector {
  private readonly buckets = new Map<string, PuzzleRow[]>();
  private readonly perBucket: number;
  private readonly keep: number;
  candidates = 0;

  constructor(perBucket: number = SELECTION.perBucket) {
    this.perBucket = perBucket;
    this.keep = perBucket + 20;
  }

  add(row: PuzzleRow): void {
    if (!qualifies(row)) return;
    this.candidates++;
    const band = Math.floor(row.rating / SELECTION.band) * SELECTION.band;
    for (const theme of row.themes) {
      const key = `${theme}:${band}`;
      let list = this.buckets.get(key);
      if (!list) {
        list = [];
        this.buckets.set(key, list);
      }
      list.push(row);
      if (list.length > this.keep * 4) this.buckets.set(key, list.sort(better).slice(0, this.keep));
    }
  }

  /** The selected rows, deduplicated, in id order; plus how many failed the replay check. */
  result(): { rows: PuzzleRow[]; dropped: number; buckets: number } {
    const byId = new Map<string, PuzzleRow>();
    const failed = new Set<string>();
    for (const list of this.buckets.values()) {
      let taken = 0;
      for (const row of list.sort(better)) {
        if (taken === this.perBucket) break;
        if (failed.has(row.id)) continue;
        if (!byId.has(row.id)) {
          if (!replays(row)) {
            failed.add(row.id);
            continue;
          }
          byId.set(row.id, row);
        }
        taken++;
      }
    }
    const rows = [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    return { rows, dropped: failed.size, buckets: this.buckets.size };
  }
}

export function toLibraryFile(rows: readonly PuzzleRow[]): LibraryFile {
  return {
    source: SOURCE_URL,
    license: 'CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/)',
    puzzles: rows.map((r) => [r.id, r.fen, r.moves.join(' '), r.rating, r.themes.join(' ')]),
  };
}

const NOTICE = `puzzles.json.gz: the Rok Learn puzzle library.

Source: Lichess puzzle database, ${SOURCE_URL}
License: CC0 1.0 Universal (public domain dedication), as stated on https://database.lichess.org/
Built by apps/server/scripts/learn/build-puzzles.ts: rating deviation <= 90, popularity >= 85,
at least 1,000 plays; top 100 per theme and 100-point rating band from 400 to 2400.
Rows: [id, FEN before the opponent's move, UCI moves (opponent first), rating, themes].
`;

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { file: { type: 'string' }, out: { type: 'string' } } });
  const outDir = values.out ? path.resolve(values.out) : OUT_DIR;
  let source: AsyncIterable<Uint8Array>;
  if (values.file) {
    source = fs.createReadStream(values.file);
  } else {
    const res = await fetch(SOURCE_URL, { headers: { 'User-Agent': 'Rok learn build script' } });
    if (!res.ok || !res.body) throw new Error(`Download failed: ${res.status}`);
    source = Readable.fromWeb(res.body);
  }
  const selector = new BucketSelector();
  const started = Date.now();
  let lines = 0;
  for await (const line of zstdLines(source)) {
    const row = parsePuzzleRow(line);
    if (row) selector.add(row);
    if (++lines % 500_000 === 0)
      console.log(`${lines} lines, ${selector.candidates} candidates, ${Math.round((Date.now() - started) / 1000)} s`);
  }
  const { rows, dropped, buckets } = selector.result();
  const gz = zlib.gzipSync(JSON.stringify(toLibraryFile(rows)), { level: 9 });
  if (gz.length > MAX_GZIP_BYTES) throw new Error(`Library is ${gz.length} bytes gzipped, over the 2 MB budget`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, LIBRARY_FILE), gz);
  fs.writeFileSync(path.join(outDir, 'NOTICE.txt'), NOTICE);
  console.log(`${rows.length} puzzles from ${buckets} buckets (${dropped} failed the replay check), ${gz.length} bytes gzipped`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
