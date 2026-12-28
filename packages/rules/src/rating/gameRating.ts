/** Fewer analyzed moves than this say too little about how someone played. */
export const GAME_RATING_MIN_MOVES = 10;

/**
 * [average accuracy, rating] at the same percentiles (1, 5, 10, 25, 50, 75, 90, 95, 99, 99.9) of 40,000 analyzed
 * Lichess games, November 2026, from apps/server/scripts/calibrate-game-rating.ts. The first one is a floor for
 * games below all of those.
 */
const ANCHORS: readonly (readonly [accuracy: number, rating: number])[] = [
  [40, 100],
  [70, 676],
  [76.3, 871],
  [79.2, 992],
  [83.4, 1235],
  [87.5, 1532],
  [91.1, 1843],
  [94, 2098],
  [95.6, 2252],
  [97.8, 2504],
  [98.9, 2681],
];

/**
 * The rating a game was worth: a game more accurate than half of all games gets the rating half of all players
 * are below. Rounded to 50, null without enough moves.
 */
export function gameRating(accuracy: number | null, moves: number): number | null {
  if (accuracy === null || moves < GAME_RATING_MIN_MOVES) return null;
  const above = ANCHORS.findIndex(([a]) => a > accuracy);
  if (above === 0) return ANCHORS[0]![1];
  if (above < 0) return Math.round(ANCHORS.at(-1)![1] / 50) * 50;
  const [a0, r0] = ANCHORS[above - 1]!;
  const [a1, r1] = ANCHORS[above]!;
  return Math.round((r0 + ((accuracy - a0) / (a1 - a0)) * (r1 - r0)) / 50) * 50;
}
