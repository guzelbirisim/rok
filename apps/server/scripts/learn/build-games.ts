/**
 * Builds src/modules/exercises/content/data/games.json.gz: the master games for Guess the move,
 * Visualize the board and the positions build-exercises.ts draws from.
 *
 * - Classics: src/modules/exercises/content/classics.pgn (games before 1950, moves are facts, notes are ours).
 * - Lichess: streamed from the monthly standard file (CC0, https://database.lichess.org/). The download is
 *   decompressed as it arrives and stopped once enough games match: both players 2300+, rapid or classical,
 *   no BOT, 30 to 70 moves, decisive, eval-annotated, at most one blunder by the winner.
 *   Player names, the game link and the site are dropped; only ratings, speed and year are kept.
 * - Every guessable ply (the chosen side's moves from move 5) gets the engine's top 5 moves with win%.
 *
 * Run: cd apps/server && npx tsx scripts/learn/build-games.ts [--month 2026-11] [--lichess 40] [--depth 18] [--threads 6]
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { type Side, toWhiteEval, winPercentFor } from '@rok/rules';
import type { GuessPly, MasterGame } from '@rok/shared';
import { Chess } from 'chess.js';
import { EnginePool } from '../../src/engine/pool';
import { GAMES_FILE } from '../../src/modules/exercises/content/files';
import { parseGame, splitPgn } from '../../src/modules/exercises/pgn';
import { zstdLines } from './zstdFrames';

const CLASSICS = new URL('../../src/modules/exercises/content/classics.pgn', import.meta.url);
const MIN_ELO = 2300;
const FIRST_GUESS_MOVE = 5;
const BLUNDER_DROP = 30;

interface RawLichess {
  speed: 'rapid' | 'classical';
  year: number;
  whiteElo: number;
  blackElo: number;
  result: '1-0' | '0-1';
  moves: string[];
}

// ------------------------------------------------------------------------------------- Lichess stream

/** White-view eval after each ply from `[%eval x]` comments; null when a ply has none. */
function parseMovetext(text: string): { sans: string[]; evals: (number | null)[] } {
  const sans: string[] = [];
  const evals: (number | null)[] = [];
  const re = /\{([^}]*)\}|(\d+\.(?:\.\.)?)|(1-0|0-1|1\/2-1\/2|\*)|([^\s{}]+)/g;
  for (const m of text.matchAll(re)) {
    if (m[1] !== undefined) {
      const ev = /\[%eval ([^\]\s]+)\]/.exec(m[1]);
      if (ev && evals.length === sans.length && sans.length > 0) {
        const raw = ev[1] as string;
        evals[sans.length - 1] = raw.startsWith('#') ? (raw.startsWith('#-') ? -100 : 100) : Number(raw);
      }
    } else if (m[4] !== undefined) {
      sans.push(m[4].replace(/[?!]+$/, ''));
      evals.push(null);
    }
  }
  return { sans, evals };
}

/** White's win% for a Lichess eval in pawns (mates as +-100). */
const whiteWin = (pawns: number) =>
  Math.abs(pawns) >= 100 ? (pawns > 0 ? 100 : 0) : winPercentFor({ type: 'cp', value: pawns * 100 }, 'white');

/** The game passes the filters in the header comment; null otherwise. */
export function acceptLichess(headers: Record<string, string>, movetext: string): RawLichess | null {
  const speed = /Rated (Rapid|Classical) game/.exec(headers.Event ?? '')?.[1]?.toLowerCase() as RawLichess['speed'] | undefined;
  if (!speed) return null;
  const whiteElo = Number(headers.WhiteElo);
  const blackElo = Number(headers.BlackElo);
  if (!(whiteElo >= MIN_ELO && blackElo >= MIN_ELO)) return null;
  if (headers.WhiteTitle === 'BOT' || headers.BlackTitle === 'BOT') return null;
  const result = headers.Result;
  if (result !== '1-0' && result !== '0-1') return null;
  if (!movetext.includes('%eval')) return null;
  const { sans, evals } = parseMovetext(movetext);
  if (sans.length < 59 || sans.length > 140) return null;
  // Every ply needs an eval (Lichess leaves the final one off after a mate).
  if (evals.slice(0, -1).some((e) => e === null)) return null;
  const winner = result === '1-0' ? 0 : 1;
  let blunders = 0;
  for (let ply = winner; ply < sans.length; ply += 2) {
    const before = ply === 0 ? 0.2 : (evals[ply - 1] ?? 0);
    const after = evals[ply] ?? before;
    const drop = winner === 0 ? whiteWin(before) - whiteWin(after) : whiteWin(after) - whiteWin(before);
    if (drop >= BLUNDER_DROP) blunders++;
  }
  if (blunders > 1) return null;
  // Replays the moves so a broken game never gets in.
  const chess = new Chess();
  try {
    for (const san of sans) chess.move(san);
  } catch {
    return null;
  }
  return { speed, year: Number((headers.UTCDate ?? headers.Date ?? '').slice(0, 4)), whiteElo, blackElo, result, moves: chess.history() };
}

/** Reads the monthly file as it downloads and stops once `want` games match (the rest is never fetched). */
export async function streamLichess(month: string, want: number): Promise<RawLichess[]> {
  const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`;
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  const found: RawLichess[] = [];
  let headers: Record<string, string> = {};
  let movetext = '';
  let scanned = 0;
  const started = Date.now();
  for await (const line of zstdLines(res.body)) {
    if (line.startsWith('[')) {
      if (movetext) {
        const game = acceptLichess(headers, movetext);
        if (game) found.push(game);
        if (found.length >= want) break;
        if (++scanned % 200_000 === 0)
          console.log(`scanned ${scanned}, kept ${found.length} (${Math.round((Date.now() - started) / 1000)} s)`);
        headers = {};
        movetext = '';
      }
      const m = /^\[(\w+) "(.*)"\]$/.exec(line);
      if (m) headers[m[1] as string] = m[2] as string;
    } else if (line.trim()) movetext += `${line} `;
  }
  console.log(`Lichess: kept ${found.length} of ${scanned} games scanned`);
  return found;
}

// ------------------------------------------------------------------------------------------- Engine

async function annotate(engine: EnginePool, moves: readonly string[], side: Side, depth: number): Promise<GuessPly[]> {
  const chess = new Chess();
  const jobs: { ply: number; fen: string; played: string; after: string }[] = [];
  moves.forEach((san, ply) => {
    const fen = chess.fen();
    const mover: Side = chess.turn() === 'w' ? 'white' : 'black';
    const move = chess.move(san);
    if (mover === side && ply >= (FIRST_GUESS_MOVE - 1) * 2)
      jobs.push({ ply, fen, played: move.from + move.to + (move.promotion ?? ''), after: chess.fen() });
  });
  return Promise.all(
    jobs.map(async (job): Promise<GuessPly> => {
      const res = await engine.search({ fen: job.fen, depth, multipv: 5 });
      const board = new Chess(job.fen);
      const top = res.lines
        .filter((l) => l.pv[0])
        .map((l) => {
          const uci = l.pv[0] as string;
          const san = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
          board.undo();
          return { uci, san, win: round(winPercentFor(toWhiteEval(l.score, side), side)) };
        });
      let win = top.find((c) => c.uci === job.played)?.win;
      if (win === undefined) {
        const reply = (await engine.search({ fen: job.after, depth })).lines[0];
        const opponent: Side = side === 'white' ? 'black' : 'white';
        win = reply ? round(winPercentFor(toWhiteEval(reply.score, opponent), side)) : 100;
      }
      return { ply: job.ply, played: job.played, win, top };
    }),
  );
}

const round = (n: number) => Math.round(n * 10) / 10;

// --------------------------------------------------------------------------------------------- Main

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      month: { type: 'string', default: '2026-11' },
      lichess: { type: 'string', default: '40' },
      depth: { type: 'string', default: '18' },
      threads: { type: 'string' },
    },
  });
  const depth = Number(values.depth);
  const threads = Number(values.threads ?? Math.max(1, Math.min(6, availableParallelism() - 1)));

  const classics = splitPgn(fs.readFileSync(CLASSICS, 'utf8')).map(parseGame);
  // The matched games are cached (names already dropped) so a rerun doesn't stream the file again.
  const cache = new URL(`../../../../.tmp/learn-data/exercises/lichess-${values.month}.json`, import.meta.url);
  let lichess: RawLichess[];
  if (fs.existsSync(cache)) lichess = JSON.parse(fs.readFileSync(cache, 'utf8'));
  else {
    lichess = await streamLichess(values.month as string, Number(values.lichess));
    fs.writeFileSync(cache, JSON.stringify(lichess));
  }

  // Deep MultiPV searches on the wasm engine can take a while; nobody waits on them.
  const engine = new EnginePool({ size: threads, maxQueued: 4096, maxQueuedPerOwner: 4096, maxWaitMs: 3_600_000, searchGraceMs: 600_000 });
  const games: MasterGame[] = [];
  const started = Date.now();
  let done = 0;
  const progress = (what: string, plies: number) =>
    console.log(`${++done}/${classics.length + lichess.length} ${what}: ${plies} plies (${Math.round((Date.now() - started) / 1000)} s)`);
  try {
    // All games at once: the pool's queue keeps every engine busy.
    const classic = classics.map(async (g): Promise<MasterGame> => {
      const h = g.headers;
      const side: Side = h.Side === 'black' ? 'black' : 'white';
      const year = Number((h.Date ?? '').slice(0, 4));
      const guess = await annotate(engine, g.moves, side, depth);
      progress(h.Title ?? '', guess.length);
      return {
        id: `c-${(h.Hero ?? 'game').toLowerCase()}-${year}`,
        title: h.Title ?? `${h.White} vs ${h.Black}`,
        place: `${h.Place}, ${year}`,
        year,
        result: h.Result as MasterGame['result'],
        source: 'classic',
        side,
        hero: h.Hero ?? null,
        level: g.moves.length <= 50 ? 1 : 2,
        moves: g.moves,
        notes: g.notes,
        guess,
      };
    });
    const online = lichess.map(async (g): Promise<MasterGame & { hard: number }> => {
      const side: Side = g.result === '1-0' ? 'white' : 'black';
      const guess = await annotate(engine, g.moves, side, depth);
      progress('lichess', guess.length);
      const disagree = guess.filter((p) => p.top[0]?.uci !== p.played).length / Math.max(1, guess.length);
      return {
        id: `l-${createHash('sha1').update(g.moves.join(' ')).digest('hex').slice(0, 10)}`,
        title: `Lichess ${g.speed} game, ${g.year} · ${g.whiteElo} vs ${g.blackElo}`,
        place: `Lichess, ${g.year}`,
        year: g.year,
        result: g.result,
        source: 'lichess',
        side,
        hero: null,
        level: 3,
        moves: g.moves,
        notes: {},
        guess,
        hard: g.moves.length / 140 + disagree,
      };
    });
    games.push(...(await Promise.all(classic)));
    const annotated = (await Promise.all(online)).sort((a, b) => a.hard - b.hard || a.id.localeCompare(b.id));
    annotated.forEach(({ hard: _, ...g }, i) => {
      games.push({ ...g, level: 3 + Math.min(2, Math.floor((i * 3) / annotated.length)) });
    });
  } finally {
    await engine.close();
  }

  const out = {
    source:
      'Classic games before 1950 (moves are facts, notes written by Rok); Lichess standard rated games (https://database.lichess.org/)',
    license: 'Public domain facts; Lichess database CC0 1.0',
    generatedAt: new Date().toISOString().slice(0, 10),
    depth,
    games,
  };
  const gz = gzipSync(JSON.stringify(out), { level: 9 });
  fs.writeFileSync(GAMES_FILE, gz);
  console.log(`Wrote ${games.length} games, ${Math.round(gz.length / 1024)} kB gzipped`);
}

if (import.meta.main) await main();
