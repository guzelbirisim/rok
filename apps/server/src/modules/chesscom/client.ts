import type { ChesscomMonth } from '@chessdc/shared';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const BASE = 'https://api.chess.com/pub';
const MINUTE = 60_000;
export const TTL = {
  profile: 10 * MINUTE,
  stats: 10 * MINUTE,
  archives: 60 * MINUTE,
  pastMonth: 24 * 60 * MINUTE,
  currentMonth: 5 * MINUTE,
};
const MAX_CACHE_ENTRIES = 500;

const profileSchema = z.object({
  username: z.string(),
  url: z.string(),
  avatar: z.string().optional(),
  title: z.string().optional(),
  location: z.string().optional(),
  joined: z.number().optional(),
  last_online: z.number().optional(),
});
export type RawProfile = z.infer<typeof profileSchema>;

const ratingSchema = z.object({
  last: z.object({ rating: z.number() }),
  best: z.object({ rating: z.number() }).optional(),
  record: z.object({ win: z.number(), loss: z.number(), draw: z.number() }),
});
// A malformed section drops just that section instead of failing the whole profile.
const statsSchema = z.object({
  chess_rapid: ratingSchema.optional().catch(undefined),
  chess_blitz: ratingSchema.optional().catch(undefined),
  chess_bullet: ratingSchema.optional().catch(undefined),
  chess_daily: ratingSchema.optional().catch(undefined),
  tactics: z
    .object({ highest: z.object({ rating: z.number() }).optional() })
    .optional()
    .catch(undefined),
  puzzle_rush: z
    .object({ best: z.object({ score: z.number() }).optional() })
    .optional()
    .catch(undefined),
});
export type RawStats = z.infer<typeof statsSchema>;

const archivesSchema = z.object({ archives: z.array(z.string()) });

const sideSchema = z.object({ username: z.string(), rating: z.number(), result: z.string() });
const gameSchema = z.object({
  url: z.string(),
  pgn: z.string().optional(),
  time_control: z.string(),
  time_class: z.enum(['rapid', 'blitz', 'bullet', 'daily']),
  rules: z.string(),
  rated: z.boolean().optional(),
  end_time: z.number(),
  eco: z.string().optional(),
  white: sideSchema,
  black: sideSchema,
});
export type RawGame = z.infer<typeof gameSchema>;
// Skip games we can't read (new variants, odd time classes) instead of failing the whole month.
const monthSchema = z.object({ games: z.array(z.unknown()) });

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

/** Requests waiting for or using the queue before new ones are turned away. */
export const MAX_PENDING_REQUESTS = 16;
/** Deadline for one chess.com call, including reading its body. */
export const REQUEST_TIMEOUT_MS = 8_000;

export interface ChesscomClientOptions {
  contact: string;
  /** Defaults to the global fetch, looked up on every call. */
  fetch?: FetchFn;
  now?: () => number;
  maxPending?: number;
  timeoutMs?: number;
}

const BUSY_MESSAGE = 'chess.com is busy. Try again in a moment.';

/**
 * chess.com Published-Data API. Requests run one at a time because chess.com rate-limits
 * parallel requests; responses are cached in memory for a while. The queue is bounded and
 * every call has a deadline, so one slow answer can't pile up everyone else's lookups.
 */
export class ChesscomClient {
  private readonly fetchFn: FetchFn;
  private readonly now: () => number;
  private readonly userAgent: string;
  private readonly maxPending: number;
  private readonly timeoutMs: number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private queue: Promise<unknown> = Promise.resolve();
  private pending = 0;

  constructor(opts: ChesscomClientOptions) {
    this.fetchFn = opts.fetch ?? ((url, init) => fetch(url, init));
    this.now = opts.now ?? (() => Date.now());
    this.userAgent = `chessdc/0.2 (contact: ${opts.contact})`;
    this.maxPending = opts.maxPending ?? MAX_PENDING_REQUESTS;
    this.timeoutMs = opts.timeoutMs ?? REQUEST_TIMEOUT_MS;
  }

  /** `fresh` skips the cache (used to verify a link code the user just saved). */
  profile(username: string, opts: { fresh?: boolean } = {}): Promise<RawProfile> {
    return this.get(`/player/${key(username)}`, TTL.profile, profileSchema, opts.fresh);
  }

  stats(username: string): Promise<RawStats> {
    return this.get(`/player/${key(username)}/stats`, TTL.stats, statsSchema);
  }

  /** Months with games, newest first. */
  async archives(username: string): Promise<ChesscomMonth[]> {
    const { archives } = await this.get(`/player/${key(username)}/games/archives`, TTL.archives, archivesSchema);
    const months: ChesscomMonth[] = [];
    for (const url of archives) {
      const m = /\/(\d{4})\/(\d{2})$/.exec(url);
      if (m) months.push({ year: Number(m[1]), month: Number(m[2]) });
    }
    return months.reverse();
  }

  /** Games of one month in chess.com's order (oldest first). */
  async monthGames(username: string, year: number, month: number): Promise<RawGame[]> {
    const d = new Date(this.now());
    const current = year === d.getUTCFullYear() && month === d.getUTCMonth() + 1;
    const path = `/player/${key(username)}/games/${year}/${String(month).padStart(2, '0')}`;
    const { games } = await this.get(path, current ? TTL.currentMonth : TTL.pastMonth, monthSchema);
    return games.flatMap((g) => {
      const r = gameSchema.safeParse(g);
      return r.success ? [r.data] : [];
    });
  }

  /** Fetches an image from chess.com's CDN (not rate-limited like the API, so not queued). Null when unavailable. */
  async image(url: string): Promise<Response | null> {
    const res = await this.withDeadline((signal) => this.fetchFn(url, { headers: { 'User-Agent': this.userAgent }, signal })).catch(
      () => null,
    );
    return res?.ok ? res : null;
  }

  private get<S extends z.ZodType>(path: string, ttl: number, schema: S, fresh = false): Promise<z.infer<S>> {
    if (!fresh) {
      const hit = this.cache.get(path);
      if (hit && hit.expiresAt > this.now()) return Promise.resolve(hit.value as z.infer<S>);
      const pending = this.inflight.get(path);
      if (pending) return pending as Promise<z.infer<S>>;
    }
    const run = this.enqueue(async () => {
      const parsed = schema.safeParse(await this.request(path));
      if (!parsed.success)
        throw new TRPCError({ code: 'BAD_GATEWAY', message: 'chess.com sent something we could not read. Try again later.' });
      this.store(path, parsed.data, ttl);
      return parsed.data as z.infer<S>;
    });
    if (!fresh) {
      this.inflight.set(path, run);
      void run.catch(() => undefined).finally(() => this.inflight.delete(path));
    }
    return run;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (this.pending >= this.maxPending) return Promise.reject(new TRPCError({ code: 'TOO_MANY_REQUESTS', message: BUSY_MESSAGE }));
    this.pending++;
    const run = this.queue.then(task, task).finally(() => this.pending--);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Runs `call` with an abort signal that fires after the deadline. */
  private async withDeadline<T>(call: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await call(controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  private request(path: string): Promise<unknown> {
    return this.withDeadline(async (signal) => {
      let res: Response;
      try {
        res = await this.fetchFn(BASE + path, { headers: { 'User-Agent': this.userAgent, Accept: 'application/json' }, signal });
      } catch {
        throw signal.aborted
          ? slowError()
          : new TRPCError({ code: 'BAD_GATEWAY', message: "Couldn't reach chess.com. Try again in a moment." });
      }
      if (res.status === 404 || res.status === 410)
        throw new TRPCError({ code: 'NOT_FOUND', message: 'No chess.com player with that name' });
      if (res.status === 429) throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: BUSY_MESSAGE });
      if (!res.ok)
        throw new TRPCError({ code: 'BAD_GATEWAY', message: `chess.com answered with an error (${res.status}). Try again later.` });
      try {
        return await res.json();
      } catch {
        if (signal.aborted) throw slowError();
        throw new TRPCError({ code: 'BAD_GATEWAY', message: 'chess.com sent something we could not read. Try again later.' });
      }
    });
  }

  private store(path: string, value: unknown, ttl: number): void {
    const now = this.now();
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      for (const [k, e] of this.cache) if (e.expiresAt <= now) this.cache.delete(k);
      // Still full: drop the oldest entries (Map keeps insertion order).
      for (const k of this.cache.keys()) {
        if (this.cache.size < MAX_CACHE_ENTRIES) break;
        this.cache.delete(k);
      }
    }
    this.cache.delete(path);
    this.cache.set(path, { value, expiresAt: now + ttl });
  }
}

const key = (username: string) => encodeURIComponent(username.toLowerCase());

const slowError = () => new TRPCError({ code: 'GATEWAY_TIMEOUT', message: 'chess.com is slow right now. Try again in a moment.' });
