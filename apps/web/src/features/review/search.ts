// The route's validateSearch loads with the route tree, so this file stays free of chess.js and @rok/rules.

/** The review's views: report (20), step through (21), explore (22) and retry (23, 24). */
export type ReviewView = 'report' | 'step' | 'explore' | 'retry';

export interface ReviewSearch {
  view?: ReviewView;
  /** Position index (moves played) for step through and explore. */
  ply?: number;
  /** Explore: UCI moves to play from `ply` straight away ("Play it" on the better line). */
  line?: string[];
  /** Retry: only this move (index into the game's moves). */
  move?: number;
}

const VIEWS: readonly ReviewView[] = ['report', 'step', 'explore', 'retry'];
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const MAX_LINE = 24;
/** No stored game is longer than this many plies; anything above is a broken link. */
const MAX_PLY = 2000;

function index(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  return Number.isInteger(n) && n >= 0 && n <= MAX_PLY ? n : undefined;
}

/** Search params of /games/$id/review. Anything invalid is dropped, so a bad link opens the report. */
export function parseReviewSearch(search: Record<string, unknown>): ReviewSearch {
  const out: ReviewSearch = {};
  if (VIEWS.includes(search.view as ReviewView)) out.view = search.view as ReviewView;
  const ply = index(search.ply);
  if (ply !== undefined) out.ply = ply;
  const move = index(search.move);
  if (move !== undefined) out.move = move;
  const raw: unknown[] = Array.isArray(search.line) ? search.line : typeof search.line === 'string' ? search.line.split(',') : [];
  if (raw.length > 0 && raw.every((m) => typeof m === 'string' && UCI.test(m))) out.line = (raw as string[]).slice(0, MAX_LINE);
  return out;
}
