/** Puzzle level (spec decision 10): Elo against the puzzle's rating. */
export const PUZZLE_START_LEVEL = 600;
/** Puzzles played with the bigger K, so a new player's level settles quickly. */
export const PUZZLE_PROVISIONAL = 30;
const LOWEST_LEVEL = 100;

export type PuzzleScoreOutcome = 'solved' | 'hint' | 'failed';

/** Solved 1, solved with a hint 0.5, a wrong move 0. */
export function puzzleScore(outcome: PuzzleScoreOutcome): number {
  return outcome === 'solved' ? 1 : outcome === 'hint' ? 0.5 : 0;
}

/** The chance a player at `level` solves a puzzle rated `rating`. */
export function expectedScore(level: number, rating: number): number {
  return 1 / (1 + 10 ** ((rating - level) / 400));
}

/** K is 40 for the first 30 puzzles, then 20. `played` counts puzzles before this one. */
export function puzzleK(played: number): number {
  return played < PUZZLE_PROVISIONAL ? 40 : 20;
}

/** The new level after one rated puzzle (rounded, never below 100) and the change. */
export function nextPuzzleLevel(level: number, rating: number, score: number, played: number): { level: number; delta: number } {
  const next = Math.max(LOWEST_LEVEL, Math.round(level + puzzleK(played) * (score - expectedScore(level, rating))));
  return { level: next, delta: next - level };
}

/** Progress through the current 100-point band, for the level meter: 812 is 12% of the way from 800 to 900. */
export function levelBand(level: number): { from: number; to: number; pct: number } {
  const from = Math.floor(level / 100) * 100;
  return { from, to: from + 100, pct: level - from };
}
