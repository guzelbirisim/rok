import { PLACEMENT_PASS, PLACEMENT_PUZZLES, type PuzzleOutcome } from '@rok/shared';

/** The placement check's grade: only clean solves count (there is no hint), 5 of 6 opens Advanced training. */
export function placementScore(outcomes: readonly PuzzleOutcome[]): { solved: number; passed: boolean; finished: boolean } {
  const solved = outcomes.filter((o) => o === 'solved').length;
  return { solved, passed: solved >= PLACEMENT_PASS, finished: outcomes.length >= PLACEMENT_PUZZLES };
}

/** The line on the result card. */
export function placementVerdict(solved: number, passed: boolean): string {
  if (passed) return `${solved} of ${PLACEMENT_PUZZLES} solved. Advanced training is open!`;
  return `${solved} of ${PLACEMENT_PUZZLES} solved. You need ${PLACEMENT_PASS}. The chess school will get you there, and you can try again any time.`;
}
