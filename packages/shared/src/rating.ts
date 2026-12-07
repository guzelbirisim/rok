/**
 * The estimated rating on your own You page (rating.estimate), from games against the computer levels
 * and friends who have an estimate. `counted` is how many games went in; `skipped` how many recent
 * ones didn't count because takebacks or many hints were used.
 */
export type RatingEstimateView =
  | { status: 'building'; counted: number; skipped: number; needed: number }
  | { status: 'wide'; counted: number; skipped: number; low: number; high: number; nextLevel: number }
  | {
      status: 'ready';
      counted: number;
      skipped: number;
      rating: number;
      low: number;
      high: number;
      /** The computer level closest to the estimate. */
      nextLevel: number;
      /** Change since the estimate `games` counted games ago; null when there is none yet. */
      trend: { delta: number; games: number } | null;
    };
