/** Star rules for Learn (spec decisions 1 and 3, Endgames, Lessons). Every result is 0 to 3. */

export const LESSON_MAX_STARS = 3;

/** Lesson stars: 3 minus one per wrong move, wrong answer or hint, never below 1 once finished. */
export function lessonStars(mistakes: number): number {
  return Math.max(1, LESSON_MAX_STARS - Math.max(0, mistakes));
}

/** In a `collect` step each jump beyond par counts as one mistake, at most two. */
export function collectMistakes(jumps: number, par: number): number {
  return Math.min(2, Math.max(0, jumps - par));
}

/** Checkpoints are 6 puzzles: 6 solved = 3 stars, 5 = 2, 4 = 1, fewer = 0 (retry). */
export function checkpointStars(solved: number): number {
  if (solved >= 6) return 3;
  return Math.max(0, solved - 3);
}

/** Endgame drills: 3 stars at or under par moves, 2 within par + 6, 1 for any other win, 0 for a miss. */
export function drillStars(won: boolean, moves: number, par: number): number {
  if (!won) return 0;
  if (moves <= par) return 3;
  if (moves <= par + 6) return 2;
  return 1;
}

/**
 * A unit's stars: the average of its lessons' stars rounded down, shown only once every lesson is done
 * (`lessons` holds 0 for unfinished ones). Null while any lesson is unfinished.
 */
export function unitStars(lessons: readonly number[]): number | null {
  if (lessons.length === 0 || lessons.some((s) => s < 1)) return null;
  return Math.floor(lessons.reduce((a, b) => a + b, 0) / lessons.length);
}
