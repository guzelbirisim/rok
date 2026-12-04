/**
 * Builds the Count the captures and What do they want? sets from the master game positions
 * (src/modules/exercises/content/data/games.json.gz, made by build-games.ts):
 *
 * - counting.json: a capture onto a square with at least two attackers and one defender. The answer comes
 *   from `see` and is kept only when the engine agrees: a "safe" capture loses at most 50 cp against the best
 *   move, an "unsafe" one loses at least what `see` predicts minus 50 cp. Levels: 1 equal pieces, 2 different
 *   values, 3 batteries and x-rays, 4 pinned pieces (where counting alone is wrong; the engine decides),
 *   5 mixed.
 * - threats.json: the position after the opponent's move; with the opponent to move again (a null move),
 *   MultiPV 6. Moves gaining 200 cp or more, or mating, are threats; a decent move that gains under 50 cp is a
 *   distractor. Four options with at least one of each.
 *
 * Run: cd apps/server && npx tsx scripts/learn/build-exercises.ts [--depth 16] [--per-level 40] [--threads 6]
 */
import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { type EngineScore, SEE_VALUES, see } from '@rok/rules';
import type { CountingItem, MasterGame, ThreatItem, ThreatOption } from '@rok/shared';
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { EnginePool } from '../../src/engine/pool';
import { COUNTING_FILE, GAMES_FILE, THREATS_FILE } from '../../src/modules/exercises/content/files';

const NAMES: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const SIDE: Record<Color, string> = { w: 'White', b: 'Black' };
const THREAT_CP = 200;
const QUIET_CP = 50;
const MATE_CP = 100_000;

/** Centipawns from the side to move, mates far beyond any material. */
const cp = (s: EngineScore | undefined) => (!s ? 0 : 'cp' in s ? s.cp : s.mate > 0 ? MATE_CP - s.mate : -MATE_CP - s.mate);

/** Every piece of `color` that joins an exchange on `square`, x-rays included, in the order they line up. */
export function exchangePieces(fen: string, square: Square, color: Color): Square[] {
  const board = new Chess(fen);
  const out: Square[] = [];
  for (;;) {
    const next = board.attackers(square, color).filter((sq) => sq !== square && !out.includes(sq));
    if (next.length === 0) return out;
    for (const sq of next) {
      out.push(sq);
      board.remove(sq);
    }
  }
}

/** A capture worth asking about, before the engine check decides the answer. */
export interface CountingCandidate extends Omit<CountingItem, 'id' | 'safe' | 'options' | 'explain' | 'level'> {
  see: number;
  /** 1 equal pieces, 2 different values, 3 batteries and x-rays, 4 a pinned piece. */
  kind: 1 | 2 | 3 | 4;
  pinned: Square | null;
}

/** A capture with the counts the exercise shows; null when it isn't a counting position. */
export function countingCandidate(fen: string, move: Move): CountingCandidate | null {
  if (!move.captured || move.isEnPassant() || move.promotion) return null;
  const to = move.to;
  const attackers = exchangePieces(fen, to, move.color);
  const enemy: Color = move.color === 'w' ? 'b' : 'w';
  const defenders = exchangePieces(fen, to, enemy);
  if (attackers.length < 2 || defenders.length < 1) return null;
  const direct = new Chess(fen);
  const directCount = direct.attackers(to, move.color).length + direct.attackers(to, enemy).length;
  // A defender that can't legally take back after the capture (pinned to its king).
  const after = new Chess(fen);
  after.move(move.san);
  const legalBack = new Set(
    after
      .moves({ verbose: true })
      .filter((m) => m.to === to)
      .map((m) => m.from),
  );
  // (A king that can't take back is just walking into check, which counting already handles.)
  const pinned = after.attackers(to, enemy).find((sq) => !legalBack.has(sq) && after.get(sq)?.type !== 'k') ?? null;
  const board = new Chess(fen);
  // "Equal pieces": every attacker and defender is worth the same (knights and bishops count alike).
  const values = new Set([...attackers, ...defenders].map((sq) => SEE_VALUES[board.get(sq)?.type as PieceSymbol]));
  const kind = pinned ? 4 : directCount < attackers.length + defenders.length ? 3 : values.size === 1 ? 1 : 2;
  return { fen, uci: move.from + move.to, san: move.san, attackers, defenders, see: see(fen, move.from + move.to), kind, pinned };
}

function list(board: Chess, squares: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const sq of squares) {
    const name = NAMES[board.get(sq as Square)?.type as PieceSymbol];
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const words = ['', 'a', 'two', 'three', 'four', 'five'];
  const parts = [...counts].map(([name, n]) =>
    n === 1 ? `${name === 'queen' || name === 'king' ? 'the' : 'a'} ${name}` : `${words[n] ?? n} ${name}s`,
  );
  return parts.length === 1 ? (parts[0] as string) : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/** Answer options and our explanation for a checked counting position. */
export function describeCounting(c: CountingCandidate, safe: boolean): Pick<CountingItem, 'options' | 'explain'> {
  const board = new Chess(c.fen);
  const to = c.uci.slice(2, 4) as Square;
  const mover = board.get(c.uci.slice(0, 2) as Square);
  const victim = board.get(to);
  const side = SIDE[mover?.color ?? 'w'];
  const other = SIDE[mover?.color === 'w' ? 'b' : 'w'];
  const victimName = NAMES[victim?.type ?? 'p'];
  const moverName = NAMES[mover?.type ?? 'p'];
  const yes = safe && c.see === 0 && !c.pinned ? "Yes, it's an even trade" : `Yes, wins the ${victimName}`;
  const no = `No, loses the ${moverName}`;
  const counts = `${side} has ${c.attackers.length} attackers on ${to} (${list(board, c.attackers)}). ${other} has ${c.defenders.length} ${c.defenders.length === 1 ? 'defender' : 'defenders'} (${list(board, c.defenders)}).`;
  let verdict: string;
  if (c.pinned)
    verdict = `Counting alone is wrong here: the ${NAMES[board.get(c.pinned)?.type as PieceSymbol]} on ${c.pinned} is pinned to its king, so it can't take back. ${safe ? `${c.san} is safe.` : `${c.san} still loses material.`}`;
  else if (c.see > 0) verdict = `So ${c.san} wins material: when the trades on ${to} are done, ${side} is ahead.`;
  else if (c.see === 0) verdict = `So ${c.san} is an even trade: both sides give up the same.`;
  else verdict = `So ${c.san} loses material: the ${moverName} is worth more than what ${side} gets back.`;
  return {
    options: [
      { text: yes, correct: safe },
      { text: no, correct: !safe },
    ],
    explain: `${counts} ${verdict}`,
  };
}

/** "Qxb7, taking the pawn" and similar, from the move itself. */
export function caption(move: Move): string {
  if (move.san.endsWith('#')) return `${move.san}, mate`;
  const bits: string[] = [];
  if (move.captured) bits.push(`taking the ${NAMES[move.captured]}`);
  if (move.san.endsWith('+')) bits.push('check');
  return bits.length ? `${move.san}, ${bits.join(' and ')}` : move.san;
}

/** The same position with the other side to move; null when that would be illegal (a side in check). */
export function nullMove(fen: string): string | null {
  const board = new Chess(fen);
  if (board.inCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const flipped = parts.join(' ');
  try {
    return new Chess(flipped).inCheck() ? null : flipped;
  } catch {
    return null;
  }
}

interface Position {
  /** Game or puzzle id, to spread picks over sources. */
  source: string;
  ply: number;
  fen: string;
  /** The move that led here. */
  last: Move;
}

function positions(games: readonly MasterGame[]): Position[] {
  const out: Position[] = [];
  for (const game of games) {
    const board = new Chess();
    game.moves.forEach((san, ply) => {
      const last = board.move(san);
      if (ply >= 8 && ply < game.moves.length - 2 && !board.isGameOver()) out.push({ source: game.id, ply, fen: board.fen(), last });
    });
  }
  return out;
}

const PUZZLES_FILE = new URL('../../src/modules/puzzles/content/data/puzzles.json.gz', import.meta.url);

/**
 * Starting positions of the puzzle library's pin puzzles (CC0), after the opponent's setup move. Pins are rare
 * in the master games, and level 4 of counting needs them. Empty when the library isn't built.
 */
function pinPuzzlePositions(): Position[] {
  if (!fs.existsSync(PUZZLES_FILE)) return [];
  // Rows: [id, fen, moves, rating, themes] (see the puzzles module's NOTICE.txt).
  const { puzzles }: { puzzles: [string, string, string, number, string][] } = JSON.parse(
    gunzipSync(fs.readFileSync(PUZZLES_FILE)).toString('utf8'),
  );
  return puzzles
    .filter(([, , , , themes]) => themes.split(' ').includes('pin'))
    .map(([id, fen, moves]) => {
      const board = new Chess(fen);
      const first = moves.split(' ')[0] as string;
      const last = board.move({ from: first.slice(0, 2), to: first.slice(2, 4), promotion: first[4] });
      return { source: `p${id}`, ply: 0, fen: board.fen(), last };
    });
}

/** Deterministic shuffle (mulberry32), so reruns pick the same candidates. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  let a = seed;
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

async function buildCounting(engine: EnginePool, all: Position[], depth: number, perLevel: number): Promise<CountingItem[]> {
  const byKind = new Map<number, CountingItem[]>();
  const candidates = shuffled(all, 1).flatMap((p) => {
    const board = new Chess(p.fen);
    return board
      .moves({ verbose: true })
      .map((m) => countingCandidate(p.fen, m))
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .map((c) => ({ ...c, game: p.source }));
  });
  const perGame = new Map<string, number>();
  const want = (kind: number) => (kind === 1 || kind === 2 ? perLevel + Math.ceil(perLevel / 4) : perLevel);
  let next = 0;
  async function lane(): Promise<void> {
    while (next < candidates.length) {
      const c = candidates[next++] as (typeof candidates)[number];
      if ((byKind.get(c.kind)?.length ?? 0) >= want(c.kind) || (perGame.get(`${c.game}:${c.kind}`) ?? 0) >= 3) continue;
      const best = cp((await engine.search({ fen: c.fen, depth })).lines[0]?.score);
      const after = new Chess(c.fen);
      after.move(c.san);
      const capture = -cp((await engine.search({ fen: after.fen(), depth })).lines[0]?.score);
      const loss = best - capture;
      let safe: boolean;
      if (c.kind === 4) {
        // Pinned pieces: the engine decides, and we keep only the cases where plain counting gets it wrong.
        safe = loss <= QUIET_CP;
        if (safe === c.see >= 0 || (!safe && loss < 150)) continue;
      } else {
        safe = c.see >= 0;
        if (safe ? loss > QUIET_CP : loss < -c.see * 100 - QUIET_CP) continue;
      }
      const items = byKind.get(c.kind) ?? [];
      if (items.length >= want(c.kind)) continue;
      const { see: _, kind: __, pinned: ___, game: ____, ...base } = c;
      items.push({ ...base, id: `n-${c.game}-${c.uci}-${items.length}`, safe, ...describeCounting(c, safe), level: c.kind });
      byKind.set(c.kind, items);
      perGame.set(`${c.game}:${c.kind}`, (perGame.get(`${c.game}:${c.kind}`) ?? 0) + 1);
      console.log(`counting ${[1, 2, 3, 4].map((k) => byKind.get(k)?.length ?? 0).join('/')}`);
      if ([1, 2, 3, 4].every((k) => (byKind.get(k)?.length ?? 0) >= want(k))) next = candidates.length;
    }
  }
  await Promise.all(Array.from({ length: 6 }, lane));
  // Level 5 mixes the extra equal and unequal trades with a few of the others.
  const out: CountingItem[] = [];
  for (const items of byKind.values()) out.push(...items.map((item, i) => (i >= perLevel ? { ...item, level: 5 } : item)));
  for (const kind of [3, 4])
    for (const item of (byKind.get(kind) ?? []).slice(0, Math.ceil(perLevel / 4))) out.push({ ...item, id: `${item.id}-m`, level: 5 });
  return out.sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
}

async function buildThreats(engine: EnginePool, all: Position[], depth: number, perLevel: number): Promise<ThreatItem[]> {
  const found: (ThreatItem & { hard: number })[] = [];
  const target = perLevel * 5;
  const perGame = new Map<string, number>();
  const pool = shuffled(
    all.filter((p) => p.ply % 3 === 0),
    2,
  );
  let next = 0;
  async function lane(): Promise<void> {
    while (next < pool.length && found.length < target) {
      const p = pool[next++] as Position;
      if ((perGame.get(p.source) ?? 0) >= 6) continue;
      const flipped = nullMove(p.fen);
      if (!flipped) continue;
      const base = -cp((await engine.search({ fen: p.fen, depth })).lines[0]?.score);
      const res = await engine.search({ fen: flipped, depth, multipv: 6 });
      const board = new Chess(flipped);
      const scored = res.lines
        .filter((l) => l.pv[0])
        .map((l) => {
          const uci = l.pv[0] as string;
          const move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
          board.undo();
          return { move, uci, gain: cp(l.score) - base, mate: 'mate' in l.score && l.score.mate > 0 };
        });
      const threats = scored.filter((s) => s.mate || s.gain >= THREAT_CP).slice(0, 3);
      const quiet = scored.filter((s) => !s.mate && s.gain < QUIET_CP && s.gain > -QUIET_CP && !s.move.captured);
      if (threats.length === 0 || quiet.length === 0 || threats.length + quiet.length < 4) continue;
      // Positions already lost for the player make poor lessons.
      if (base >= THREAT_CP * 2) continue;
      const options: ThreatOption[] = [
        ...threats.map((s) => ({
          san: s.move.san,
          uci: s.uci,
          caption: caption(s.move),
          threat: true,
          why: s.mate ? `${s.move.san} leads to mate if you ignore it.` : `${s.move.san} wins material next move if you ignore it.`,
        })),
        ...quiet.slice(0, 4 - threats.length).map((s) => ({
          san: s.move.san,
          uci: s.uci,
          caption: caption(s.move),
          threat: false,
          why: `${s.move.san} is a fine idea for ${SIDE[board.turn()]}, but it isn't a threat yet: nothing gets won next move.`,
        })),
      ];
      const hard = threats.reduce((n, s) => n + (s.move.captured || s.move.san.includes('+') ? 1 : 2), 0) + threats.length;
      found.push({
        id: `t-${p.source}-${p.ply}`,
        fen: p.fen,
        last: { san: p.last.san, from: p.last.from, to: p.last.to },
        options: shuffled(options, p.ply),
        level: 0,
        hard,
      });
      perGame.set(p.source, (perGame.get(p.source) ?? 0) + 1);
      console.log(`threats ${found.length}/${target}`);
    }
  }
  await Promise.all(Array.from({ length: 6 }, lane));
  found.sort((a, b) => a.hard - b.hard || a.id.localeCompare(b.id));
  return found.map(({ hard: _, ...t }, i) => ({ ...t, level: 1 + Math.min(4, Math.floor((i * 5) / found.length)) }));
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      depth: { type: 'string', default: '16' },
      'per-level': { type: 'string', default: '40' },
      threads: { type: 'string' },
      /** Rebuild just one file: 'counting' or 'threats'. */
      only: { type: 'string' },
    },
  });
  const depth = Number(values.depth);
  const perLevel = Number(values['per-level']);
  const threads = Number(values.threads ?? Math.max(1, Math.min(6, availableParallelism() - 1)));
  const { games }: { games: MasterGame[] } = JSON.parse(gunzipSync(fs.readFileSync(GAMES_FILE)).toString('utf8'));
  const all = positions(games);
  console.log(`${all.length} positions from ${games.length} games`);
  const engine = new EnginePool({ size: threads, maxQueued: 4096, maxQueuedPerOwner: 4096, maxWaitMs: 3_600_000, searchGraceMs: 600_000 });
  try {
    const counting =
      values.only === 'threats' ? null : await buildCounting(engine, [...all, ...pinPuzzlePositions()], Math.min(depth, 14), perLevel);
    const threats = values.only === 'counting' ? null : await buildThreats(engine, all, depth, perLevel);
    const meta = {
      source: 'Positions from games.json.gz (classic games and Lichess CC0 games)',
      generatedAt: new Date().toISOString().slice(0, 10),
      depth,
    };
    const write = (file: URL, items: unknown[]) =>
      fs.writeFileSync(
        file,
        `${JSON.stringify({ ...meta, items: [] }).replace('"items":[]', `"items":[\n${items.map((i) => JSON.stringify(i)).join(',\n')}\n]`)}\n`,
      );
    if (counting) write(COUNTING_FILE, counting);
    if (threats) write(THREATS_FILE, threats);
    console.log(`Wrote ${counting?.length ?? 0} counting and ${threats?.length ?? 0} threat exercises`);
  } finally {
    await engine.close();
  }
}

if (import.meta.main) await main();
