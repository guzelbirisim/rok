/**
 * Builds src/modules/daily/daily.seed.json: positions where the player is to move with a clear,
 * non-trivial edge. Source: Lichess puzzles (CC0, scripts/data/puzzles.seed.json) themed
 * advantage/crushing, without mate themes. Each puzzle's full solution is played, then the
 * engine's best reply; the result is evaluated and kept if the player is up material and the
 * eval sits inside one of the daily eval buckets.
 *
 * Run: cd apps/server && npx tsx scripts/build-daily-seed.ts [--limit N] [--depth D] [--threads T]
 */
import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { otherSide, positionOutcome, replayMoves } from '@chessdc/rules';
import { z } from 'zod';
import { EnginePool } from '../src/engine/pool';
import { materialEdge } from '../src/modules/daily/material';
import { bucketOf, DAILY_SEED_FILE, type DailyPosition, type DailySeed, EVAL_BUCKETS } from '../src/modules/daily/schedule';

const INPUT = new URL('./data/puzzles.seed.json', import.meta.url);
const KEEP_THEMES = /\b(advantage|crushing)\b/;
const MATE_THEMES = /\bmate/i;

const inputSchema = z.object({
  source: z.string(),
  license: z.string(),
  puzzles: z.array(z.object({ id: z.string(), fen: z.string(), moves: z.string(), themes: z.string() })),
});
type Puzzle = z.infer<typeof inputSchema>['puzzles'][number];

type Verdict = { keep: DailyPosition } | { drop: 'game-over' | 'mate' | 'trivial' | 'unclear' | 'no-material-edge' };

async function judge(engine: EnginePool, puzzle: Puzzle, depth: number): Promise<Verdict> {
  // The prototype's seed builder already checked every solution is legal.
  const replay = replayMoves(puzzle.fen, puzzle.moves.split(' '));
  if (positionOutcome(replay.chess)) return { drop: 'game-over' };
  // moves[0] is the opponent's setup move, so the solver is the other side.
  const color = otherSide(replay.steps[0]!.side);

  const reply = await engine.search({ fen: replay.chess.fen(), depth });
  if (!reply.bestmove) return { drop: 'game-over' };
  const after = replayMoves(replay.chess.fen(), [reply.bestmove]);
  if (positionOutcome(after.chess)) return { drop: 'game-over' };
  const fen = after.chess.fen();

  const score = (await engine.search({ fen, depth })).lines[0]?.score;
  if (!score) return { drop: 'game-over' };
  if ('mate' in score) return { drop: score.mate > 0 ? 'trivial' : 'mate' };
  if (score.cp > EVAL_BUCKETS[EVAL_BUCKETS.length - 1]!.maxCp) return { drop: 'trivial' };
  const bucket = bucketOf(score.cp);
  if (bucket === null) return { drop: 'unclear' };
  if (materialEdge(fen, color) < 1) return { drop: 'no-material-edge' };
  return { keep: { id: puzzle.id, fen, color, eval: score.cp, bucket } };
}

/** Deterministic sample spread over the whole (rating-sorted) input. */
function sample<T>(items: readonly T[], limit: number): T[] {
  if (items.length <= limit) return [...items];
  return Array.from({ length: limit }, (_, i) => items[Math.floor((i * items.length) / limit)]!);
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { limit: { type: 'string', default: '100000' }, depth: { type: 'string', default: '14' }, threads: { type: 'string' } },
  });
  const limit = Number(values.limit);
  const depth = Number(values.depth);
  const threads = Number(values.threads ?? Math.max(1, Math.min(6, availableParallelism() - 1)));

  const input = inputSchema.parse(JSON.parse(fs.readFileSync(INPUT, 'utf8')));
  const candidates = sample(
    input.puzzles.filter((p) => KEEP_THEMES.test(p.themes) && !MATE_THEMES.test(p.themes)),
    limit,
  );
  console.log(`Evaluating ${candidates.length} puzzles at depth ${depth} on ${threads} engines`);

  const engine = new EnginePool({ size: threads });
  const kept: DailyPosition[] = [];
  const drops = new Map<string, number>();
  const started = Date.now();
  let next = 0;
  let done = 0;
  async function lane(): Promise<void> {
    while (next < candidates.length) {
      const verdict = await judge(engine, candidates[next++]!, depth);
      if ('keep' in verdict) kept.push(verdict.keep);
      else drops.set(verdict.drop, (drops.get(verdict.drop) ?? 0) + 1);
      if (++done % 100 === 0) console.log(`${done}/${candidates.length} (${Math.round((Date.now() - started) / 1000)} s)`);
    }
  }
  try {
    await Promise.all(Array.from({ length: threads }, lane));
  } finally {
    await engine.close();
  }

  kept.sort((a, b) => a.bucket - b.bucket || a.id.localeCompare(b.id));
  const seed: DailySeed = {
    source: `${input.source} (advantage/crushing puzzles, solution + engine reply)`,
    license: input.license,
    generatedAt: new Date().toISOString().slice(0, 10),
    depth,
    positions: kept,
  };
  // One position per line keeps the file compact and its diffs readable.
  const body = seed.positions.map((p) => JSON.stringify(p)).join(',\n');
  fs.writeFileSync(
    DAILY_SEED_FILE,
    `${JSON.stringify({ ...seed, positions: [] }).replace('"positions":[]', `"positions":[\n${body}\n]`)}\n`,
  );

  const perBucket = EVAL_BUCKETS.map((b) => `${b.bucket} [${b.minCp}-${b.maxCp}]: ${kept.filter((p) => p.bucket === b.bucket).length}`);
  console.log(`Kept ${kept.length} in ${Math.round((Date.now() - started) / 1000)} s. Buckets: ${perBucket.join(', ')}`);
  console.log(`Dropped: ${[...drops].map(([k, v]) => `${k} ${v}`).join(', ')}`);
}

await main();
