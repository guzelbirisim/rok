import type { Rated } from './estimate';

/**
 * Player ratings for rated games: Glicko (Mark Glickman), the system chess.com uses. Every rating carries how
 * sure it is (`sd`, Glicko's RD): new players move by a hundred points or more a game, settled ones by a few.
 */

export const GLICKO_Q = Math.LN10 / 400;

/** Glicko's discount for an opponent whose own rating is uncertain. */
export function glickoWeight(sd: number): number {
  return 1 / Math.sqrt(1 + (3 * GLICKO_Q * GLICKO_Q * sd * sd) / (Math.PI * Math.PI));
}

/** Nobody is known better than this, so a settled player still moves by up to about 10 points a game. */
const MIN_SD = 60;
const MAX_SD = 350;
/** Away for a year, a settled player is about as uncertain as after their first few games. */
const DRIFT_PER_DAY = (150 ** 2 - MIN_SD ** 2) / 365;
const LOWEST = 100;
/** Above this a rating is still settling: shown with a "?" and left out of the ranking. */
export const PROVISIONAL_SD = 150;

/** Where everyone starts who didn't pick a level: most Rok players are beginners (see RATING_PRIOR). */
export const NEW_PLAYER: Rated = { rating: 800, sd: MAX_SD };

/** Names for a settled rating, lowest first; each starts at `from`. */
export const RATING_TIERS = [
  { id: 'wood', from: 0 },
  { id: 'bronze', from: 700 },
  { id: 'silver', from: 1000 },
  { id: 'gold', from: 1300 },
  { id: 'platinum', from: 1600 },
  { id: 'diamond', from: 1900 },
  { id: 'master', from: 2200 },
] as const;
export type RatingTier = (typeof RATING_TIERS)[number]['id'];

export function ratingTier(rating: number): RatingTier {
  return RATING_TIERS.findLast((t) => rating >= t.from)?.id ?? 'wood';
}

export function isProvisional(sd: number): boolean {
  return sd > PROVISIONAL_SD;
}

/** A rating after `days` without a rated game: the number stays, the certainty fades. */
export function afterBreak({ rating, sd }: Rated, days: number): Rated {
  return { rating, sd: Math.min(MAX_SD, Math.sqrt(sd * sd + DRIFT_PER_DAY * Math.max(0, days))) };
}

/**
 * How much a game counts when two people already played `earlier` rated games against each other that day: two
 * full ones, then less and less, so a pair can't lift a rating by playing each other all day.
 */
export function repeatWeight(earlier: number): number {
  return [1, 1, 0.5, 0.25][earlier] ?? 0.1;
}

/**
 * `player`'s rating after one game; `score` is 1 for a win, 0.5 for a draw, 0 for a loss. `gameWeight` below 1
 * counts as that fraction of a game, for the number and for how sure it is.
 */
export function rateGame(player: Rated, opponent: Rated, score: number, gameWeight = 1): Rated {
  const weight = glickoWeight(opponent.sd);
  const expected = 1 / (1 + 10 ** ((-weight * (player.rating - opponent.rating)) / 400));
  const information = GLICKO_Q * GLICKO_Q * weight * weight * expected * (1 - expected);
  const variance = 1 / (1 / (player.sd * player.sd) + gameWeight * information);
  return {
    rating: Math.max(LOWEST, player.rating + gameWeight * GLICKO_Q * variance * weight * (score - expected)),
    sd: Math.max(MIN_SD, Math.sqrt(variance)),
  };
}

/** Each speed has its own rating, like on chess.com. */
export const RATING_POOLS = ['bullet', 'blitz', 'rapid'] as const;
export type RatingPool = (typeof RATING_POOLS)[number];

/** The speed of a clock, by estimated game length (base + 40 increments), like Lichess. */
export function ratingPool({ initialMs, incrementMs }: { initialMs: number; incrementMs: number }): RatingPool {
  const estimate = initialMs + 40 * incrementMs;
  if (estimate < 3 * 60_000) return 'bullet';
  return estimate < 8 * 60_000 ? 'blitz' : 'rapid';
}
