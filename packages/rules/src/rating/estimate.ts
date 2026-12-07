import { PUZZLE_PROVISIONAL } from '../learn/elo';

/** A rating and how sure it is (one standard deviation, Glicko's RD). */
export interface Rated {
  rating: number;
  sd: number;
}

/** One game for the estimate, from the player's side. */
export interface RatedGame {
  /** 1 win, 0.5 draw, 0 loss. */
  score: number;
  /** 1 for a clean game, less when help was used. */
  weight: number;
  opponent: Rated;
}

/**
 * The computer levels as rated opponents: the measured `strength` labels of AI_LEVELS
 * (.tmp/botlevels/results.md), each ±150 because the labels come from human blunder rates.
 * Grandmaster is a floor ("2800+"), so it is less certain.
 */
export const BOT_ANCHORS: Readonly<Record<number, Rated>> = {
  1: { rating: 300, sd: 150 },
  2: { rating: 500, sd: 150 },
  3: { rating: 700, sd: 150 },
  4: { rating: 900, sd: 150 },
  5: { rating: 1200, sd: 150 },
  6: { rating: 1600, sd: 150 },
  7: { rating: 1900, sd: 150 },
  8: { rating: 2200, sd: 150 },
  9: { rating: 2800, sd: 300 },
};

/** Where a player with nothing else to go on starts: most Rok players are beginners. */
export const RATING_PRIOR: Rated = { rating: 800, sd: 400 };
/** Counted games (by weight) before an estimate shows. */
export const RATING_MIN_GAMES = 5;
/** Wider than this (one sd) and the estimate is still a wide guess. */
export const RATING_MAX_SD = 200;
/** Only the latest counted games, so the estimate follows a player who improves. */
export const RATING_WINDOW = 40;
/** The trend compares with the estimate this many counted games ago. */
export const RATING_TREND_GAMES = 10;
const LOWEST = 100;

const Q = Math.LN10 / 400;

/** Glicko's discount for an opponent whose own rating is uncertain. */
function g(sd: number): number {
  return 1 / Math.sqrt(1 + (3 * Q * Q * sd * sd) / (Math.PI * Math.PI));
}

/** The starting point: the puzzle level once it has settled, otherwise RATING_PRIOR. */
export function ratingPrior(puzzleLevel: number, puzzlesPlayed: number): Rated {
  return puzzlesPlayed >= PUZZLE_PROVISIONAL ? { rating: puzzleLevel, sd: 300 } : RATING_PRIOR;
}

/**
 * The most likely rating given the prior and the games (Elo expected scores with Glicko's
 * opponent discount), and its sd from the curvature there. All games at once, so the order
 * they were played in doesn't matter.
 */
export function estimateRating(games: readonly RatedGame[], prior: Rated): Rated {
  const precision = 1 / (prior.sd * prior.sd);
  const curve = (r: number) => {
    let slope = -(r - prior.rating) * precision;
    let bend = -precision;
    for (const game of games) {
      if (game.weight <= 0) continue;
      const k = g(game.opponent.sd);
      const expected = 1 / (1 + 10 ** ((-k * (r - game.opponent.rating)) / 400));
      slope += game.weight * Q * k * (game.score - expected);
      bend -= game.weight * Q * Q * k * k * expected * (1 - expected);
    }
    return { slope, bend };
  };
  // The log-posterior is concave, so Newton converges; the step cap keeps lopsided records calm.
  let r = prior.rating;
  for (let i = 0; i < 50; i++) {
    const { slope, bend } = curve(r);
    const step = Math.max(-300, Math.min(300, -slope / bend));
    r += step;
    if (Math.abs(step) < 0.01) break;
  }
  return { rating: r, sd: 1 / Math.sqrt(-curve(r).bend) };
}

/** The shown range: one sd each way, out to whole 50s, never below 100. */
export function ratingRange({ rating, sd }: Rated): { low: number; high: number } {
  return { low: Math.max(LOWEST, Math.floor((rating - sd) / 50) * 50), high: Math.max(LOWEST + 50, Math.ceil((rating + sd) / 50) * 50) };
}

/** The computer level (1-8) closest to a rating: an even game there teaches the estimate the most. */
export function nearestLevel(rating: number): number {
  let best = 1;
  for (let level = 2; level <= 8; level++) {
    if (Math.abs(BOT_ANCHORS[level]!.rating - rating) < Math.abs(BOT_ANCHORS[best]!.rating - rating)) best = level;
  }
  return best;
}

export type RatingSummary =
  | { status: 'building'; counted: number; needed: number }
  | { status: 'wide'; counted: number; low: number; high: number; nextLevel: number }
  | {
      status: 'ready';
      counted: number;
      rating: number;
      low: number;
      high: number;
      nextLevel: number;
      /** Change since the estimate `games` counted games ago, in tens; null without an earlier estimate. */
      trend: { delta: number; games: number } | null;
    };

const weightOf = (games: readonly RatedGame[]) => games.reduce((sum, g) => sum + g.weight, 0);

/** What the card shows, from the counted games (oldest first, the window already applied). */
export function summarizeRating(games: readonly RatedGame[], prior: Rated): RatingSummary {
  const counted = games.length;
  const weight = weightOf(games);
  if (weight < RATING_MIN_GAMES) return { status: 'building', counted, needed: Math.ceil(RATING_MIN_GAMES - weight) };
  const now = estimateRating(games, prior);
  const range = ratingRange(now);
  const nextLevel = nearestLevel(now.rating);
  if (now.sd > RATING_MAX_SD) return { status: 'wide', counted, ...range, nextLevel };

  let trend: { delta: number; games: number } | null = null;
  for (let back = Math.min(RATING_TREND_GAMES, counted - 1); back >= 1; back--) {
    const before = games.slice(0, counted - back);
    if (weightOf(before) < RATING_MIN_GAMES) continue;
    trend = { delta: Math.round((now.rating - estimateRating(before, prior).rating) / 10) * 10, games: back };
    break;
  }
  return { status: 'ready', counted, rating: Math.round(now.rating), ...range, nextLevel, trend };
}
