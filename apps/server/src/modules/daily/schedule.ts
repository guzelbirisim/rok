import fs from 'node:fs';
import type { Color } from '@rok/shared';
import { z } from 'zod';

export const DAY_MS = 86_400_000;
/** Daily #1 was played on this UTC day. */
const LAUNCH_MS = Date.UTC(2026, 11, 1);

/** UTC date as YYYY-MM-DD. */
export function utcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The daily number of the UTC day containing `ms` (#1 = launch day). */
export function dayNumberAt(ms: number): number {
  return Math.floor((ms - LAUNCH_MS) / DAY_MS) + 1;
}

export function dayStartMs(day: number): number {
  return LAUNCH_MS + (day - 1) * DAY_MS;
}

/** 0 = Monday ... 6 = Sunday. */
export function weekdayOf(day: number): number {
  return (new Date(dayStartMs(day)).getUTCDay() + 6) % 7;
}

/**
 * Eval buckets for seed positions, in centipawns from the player's side after the engine's reply.
 * Seeds outside [150, 1200] are dropped by the seed builder (unclear or trivial). Bounds are cut
 * from the seed's eval spread (depth 14) so every bucket holds 100+ positions, i.e. 2+ years
 * of its weekday without a repeat.
 */
export const EVAL_BUCKETS = [
  { bucket: 0, minCp: 150, maxCp: 310 },
  { bucket: 1, minCp: 310, maxCp: 380 },
  { bucket: 2, minCp: 380, maxCp: 440 },
  { bucket: 3, minCp: 440, maxCp: 500 },
  { bucket: 4, minCp: 500, maxCp: 570 },
  { bucket: 5, minCp: 570, maxCp: 680 },
  { bucket: 6, minCp: 680, maxCp: 1200 },
] as const;

export function bucketOf(cp: number): number | null {
  const last = EVAL_BUCKETS[EVAL_BUCKETS.length - 1]!;
  if (cp === last.maxCp) return last.bucket;
  return EVAL_BUCKETS.find((b) => cp >= b.minCp && cp < b.maxCp)?.bucket ?? null;
}

export interface WeekdayRamp {
  weekday: string;
  /** Seed eval buckets this weekday draws from. */
  buckets: readonly number[];
  /** Computer level (AI_LEVELS) the player faces. */
  level: number;
}

/**
 * Monday: a big edge against a weak computer. Sunday: a small edge against a stronger one.
 * Each weekday has its own eval bucket; the level climbs every other day and stays within the
 * levels that sometimes play a weaker move (1-4), because from level 5 up hardly anyone won.
 */
export const WEEKDAY_RAMP: readonly WeekdayRamp[] = [
  { weekday: 'Monday', buckets: [6], level: 1 },
  { weekday: 'Tuesday', buckets: [5], level: 1 },
  { weekday: 'Wednesday', buckets: [4], level: 2 },
  { weekday: 'Thursday', buckets: [3], level: 2 },
  { weekday: 'Friday', buckets: [2], level: 3 },
  { weekday: 'Saturday', buckets: [1], level: 3 },
  { weekday: 'Sunday', buckets: [0], level: 4 },
];

export interface DailyPosition {
  /** Source puzzle id (Lichess). */
  id: string;
  /** Start position; the player is to move. */
  fen: string;
  color: Color;
  /** Engine eval for the player, centipawns. */
  eval: number;
  bucket: number;
}

export const dailySeedSchema = z.object({
  source: z.string(),
  license: z.string(),
  generatedAt: z.string(),
  depth: z.number().int(),
  positions: z.array(
    z.object({
      id: z.string().min(1),
      fen: z.string().min(1),
      color: z.enum(['white', 'black']),
      eval: z.number().int(),
      bucket: z.number().int().min(0),
    }),
  ),
});
export type DailySeed = z.infer<typeof dailySeedSchema>;

export const DAILY_SEED_FILE = new URL('./daily.seed.json', import.meta.url);

/** Positions bundled with the server (see scripts/build-daily-seed.ts). */
export function loadDailySeed(): DailyPosition[] {
  return dailySeedSchema.parse(JSON.parse(fs.readFileSync(DAILY_SEED_FILE, 'utf8'))).positions;
}

/** Small seeded PRNG (mulberry32), so every server agrees on the order. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledOrder(size: number, seed: number): number[] {
  const random = seededRandom(seed);
  const order = Array.from({ length: size }, (_, i) => i);
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

export interface DailyChallenge {
  number: number;
  date: string;
  /** 0 = Monday. */
  weekday: number;
  position: DailyPosition;
  level: number;
}

/**
 * Picks each UTC day's position. Every weekday draws from its own buckets (WEEKDAY_RAMP) and
 * walks them in a fixed shuffled order, so nothing repeats until that pool is used up; then a
 * new shuffle starts. The same seed gives the same pick on any server, in any input order.
 */
export class DailySchedule {
  private readonly pools: DailyPosition[][];
  private readonly orders = new Map<string, number[]>();

  constructor(positions: readonly DailyPosition[]) {
    const sorted = [...positions].sort((a, b) => a.id.localeCompare(b.id));
    this.pools = WEEKDAY_RAMP.map((ramp) => sorted.filter((p) => ramp.buckets.includes(p.bucket)));
    const empty = this.pools.findIndex((pool) => pool.length === 0);
    if (empty >= 0) throw new Error(`No daily positions for ${WEEKDAY_RAMP[empty]!.weekday}`);
  }

  forDay(day: number): DailyChallenge {
    const weekday = weekdayOf(day);
    const pool = this.pools[weekday]!;
    // How many times this weekday came before (negative before launch, which only tests reach).
    const visit = Math.floor((day - 1) / 7);
    const cycle = Math.floor(visit / pool.length);
    const order = this.order(weekday, cycle, pool.length);
    const index = order[visit - cycle * pool.length]!;
    return { number: day, date: utcDate(dayStartMs(day)), weekday, position: pool[index]!, level: WEEKDAY_RAMP[weekday]!.level };
  }

  private order(weekday: number, cycle: number, size: number): number[] {
    const key = `${weekday}:${cycle}`;
    let order = this.orders.get(key);
    if (!order) {
      order = shuffledOrder(size, cycle * 7 + weekday + 1);
      this.orders.set(key, order);
    }
    return order;
  }
}
