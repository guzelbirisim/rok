import type { EndgameResult } from '@rok/shared';
import { asc, count, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { tablebaseCache } from './schema';

/** A trimmed tablebase answer: the result for the side to move and its moves, best first. */
export interface TablebaseEntry {
  result: EndgameResult;
  /** `result` is for the side making the move, with best play after it. */
  moves: { uci: string; result: EndgameResult }[];
}

export interface TablebaseDeps {
  db: Db;
  /** e.g. https://tablebase.lichess.org */
  url: string;
  /** Named in the User-Agent, as the Lichess API asks. */
  publicUrl: string;
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  /** Cached answers kept; the oldest go first past it. */
  maxCacheRows?: number;
}

/** After a 429 (the API's "wait a minute") or a network failure, don't ask again for this long. */
export const BACKOFF_MS = 60_000;
/** The public tablebase covers up to 7 pieces. */
export const MAX_PIECES = 7;
/**
 * Positions come from players (any legal 7-piece FEN), so the cache is capped. Answers never change, so
 * there's no expiry: past the cap the oldest go, a tenth of it at a time.
 */
export const MAX_CACHE_ROWS = 50_000;
/** Requests waiting for the API at most; more get null (the engine answers) instead of a long wait. */
export const MAX_QUEUED = 16;

/** Lichess categories (for the side to move) to our three results; null for "unknown". */
function readCategory(category: unknown): EndgameResult | null {
  if (category === 'win' || category === 'maybe-win') return 'win';
  if (category === 'loss' || category === 'maybe-loss') return 'loss';
  // A cursed win or blessed loss is a draw under the 50-move rule.
  if (category === 'draw' || category === 'cursed-win' || category === 'blessed-loss') return 'draw';
  return null;
}

const FLIP: Record<EndgameResult, EndgameResult> = { win: 'loss', draw: 'draw', loss: 'win' };

/** The FEN without its halfmove clock and move number. */
export const toEpd = (fen: string) => fen.trim().split(/\s+/).slice(0, 4).join(' ');

/**
 * The Lichess tablebase API behind a capped SQLite cache (spec, Endgames): one request at a time, at
 * most `MAX_QUEUED` waiting, a minute's pause after a 429 or a network failure, and null whenever it
 * can't answer, so the caller falls back to the engine.
 */
export class TablebaseClient {
  private readonly deps: TablebaseDeps;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  private chain: Promise<unknown> = Promise.resolve();
  private pausedUntil = 0;
  private queued = 0;
  /** Rows in the cache, counted on the first insert. */
  private rows: number | null = null;

  constructor(deps: TablebaseDeps) {
    this.deps = deps;
    this.fetch = deps.fetch ?? globalThis.fetch;
    this.now = deps.now ?? Date.now;
  }

  /**
   * The answer for `fen`, from the cache or the API; null when unavailable. `mayFetch` is asked only when
   * the API would be called (the caller's quota); false skips it.
   */
  lookup(fen: string, mayFetch: () => boolean = () => true): Promise<TablebaseEntry | null> {
    const epd = toEpd(fen);
    const cached = this.cached(epd);
    if (cached || this.now() < this.pausedUntil || this.queued >= MAX_QUEUED || !mayFetch()) return Promise.resolve(cached);
    this.queued++;
    const run = this.chain.then(() => this.request(fen, epd)).finally(() => this.queued--);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private cached(epd: string): TablebaseEntry | null {
    const row = this.deps.db.select().from(tablebaseCache).where(eq(tablebaseCache.epd, epd)).get();
    return row ? (row.json as unknown as TablebaseEntry) : null;
  }

  private async request(fen: string, epd: string): Promise<TablebaseEntry | null> {
    // A queued twin may have filled the cache, or a 429 may have come in, while this one waited.
    const cached = this.cached(epd);
    if (cached || this.now() < this.pausedUntil) return cached;
    let body: { category?: unknown; moves?: { uci?: unknown; category?: unknown }[] };
    try {
      const res = await this.fetch(`${this.deps.url.replace(/\/+$/, '')}/standard?fen=${encodeURIComponent(fen)}`, {
        headers: { 'User-Agent': `Rok (${this.deps.publicUrl})`, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.deps.timeoutMs ?? 5_000),
      });
      if (res.status === 429) {
        this.pausedUntil = this.now() + BACKOFF_MS;
        return null;
      }
      if (!res.ok) return null;
      body = (await res.json()) as typeof body;
    } catch {
      this.pausedUntil = this.now() + BACKOFF_MS;
      return null;
    }
    const result = readCategory(body.category);
    if (!result) return null;
    const moves: TablebaseEntry['moves'] = [];
    for (const m of body.moves ?? []) {
      const after = readCategory(m.category);
      if (typeof m.uci === 'string' && after) moves.push({ uci: m.uci, result: FLIP[after] });
    }
    const entry: TablebaseEntry = { result, moves };
    const { changes } = this.deps.db
      .insert(tablebaseCache)
      .values({ epd, json: entry as unknown as Record<string, unknown>, fetchedAt: this.now() })
      .onConflictDoNothing()
      .run();
    if (changes) this.trim();
    return entry;
  }

  /** Keeps the cache under its cap, dropping the oldest answers. */
  private trim(): void {
    const db = this.deps.db;
    const max = this.deps.maxCacheRows ?? MAX_CACHE_ROWS;
    this.rows = this.rows === null ? (db.select({ n: count() }).from(tablebaseCache).get()?.n ?? 0) : this.rows + 1;
    if (this.rows <= max) return;
    const oldest = db
      .select({ epd: tablebaseCache.epd })
      .from(tablebaseCache)
      .orderBy(asc(tablebaseCache.fetchedAt))
      .limit(this.rows - Math.floor(max * 0.9));
    this.rows -= db.delete(tablebaseCache).where(inArray(tablebaseCache.epd, oldest)).run().changes;
  }
}
