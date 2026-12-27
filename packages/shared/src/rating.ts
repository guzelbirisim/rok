import type { Color } from './games';
import type { PublicUser } from './users';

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

/** Speeds with their own rating, by the clock (`ratingPool` in @rok/rules). */
export type RatingPool = 'bullet' | 'blitz' | 'rapid';

/** A public rating from rated games. `provisional`: still settling, shown with a "?". */
export interface RatingValue {
  rating: number;
  provisional: boolean;
}

export interface PlayerRating extends RatingValue {
  pool: RatingPool;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Highest rating since it settled; null until then. */
  peak: number | null;
  /** The rating after each of the latest rated games, oldest first. */
  history: number[];
}

/** What one rated game did to a player's rating. */
export interface RatingChange {
  before: RatingValue;
  after: RatingValue;
}

/**
 * rating.game: null for games that weren't rated. `server` is what it did to the ratings of the Discord server it
 * was played in; null for a game outside servers.
 */
export interface GameRatingsView {
  pool: RatingPool;
  overall: Record<Color, RatingChange>;
  server: Record<Color, RatingChange> | null;
}

export interface RatingBoardEntry extends RatingValue {
  /** Null while the rating is still settling. */
  rank: number | null;
  user: PublicUser;
  games: number;
}

export interface RatingBoard {
  /** Settled ratings best first, then the ones still settling. */
  entries: RatingBoardEntry[];
  /** The viewer's own row, also when it is below the listed ones; null without a rated game at this speed. */
  me: RatingBoardEntry | null;
}
