/** Skill levels and the training level (spec decisions 6 and 7). */

export const LEVELS_PER_SKILL = 5;

/** A level is passed with 70% or more. Integer math, so 7 of 10 passes exactly. */
export function levelPassed(score: number, total: number): boolean {
  return total > 0 && score * 10 >= total * 7;
}

/** Filled bars: passed levels counted from level 1 without a gap (a level opens only after the one before it). */
export function filledBars(passed: Iterable<number>): number {
  const set = new Set(passed);
  let n = 0;
  while (n < LEVELS_PER_SKILL && set.has(n + 1)) n++;
  return n;
}

export type SkillLock = 'open' | 'locked' | 'later';

/**
 * Whether a skill can be trained. Skills 1 to 3 of a column open with Advanced training; skill 4 needs the
 * three above it at level 3 or more. Skills not built yet stay 'later' whatever the levels.
 */
export function skillLock(skill: { index: number; later?: boolean }, advancedOpen: boolean, columnBars: readonly number[]): SkillLock {
  if (skill.later) return 'later';
  if (!advancedOpen) return 'locked';
  if (skill.index <= 3) return 'open';
  return columnBars.slice(0, 3).every((bars) => bars >= 3) ? 'open' : 'locked';
}

/** Training level: all filled skill bars divided by 2, rounded down. A summary number only. */
export function trainingLevel(totalBars: number): number {
  return Math.floor(Math.max(0, totalBars) / 2);
}
