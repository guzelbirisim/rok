import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { PLACEMENT_PASS, PLACEMENT_PUZZLES, type PuzzleOutcome } from '@rok/shared';

/** The placement check's grade: only clean solves count (there is no hint), 5 of 6 skips you ahead to Advanced training. */
export function placementScore(outcomes: readonly PuzzleOutcome[]): { solved: number; passed: boolean; finished: boolean } {
  const solved = outcomes.filter((o) => o === 'solved').length;
  return { solved, passed: solved >= PLACEMENT_PASS, finished: outcomes.length >= PLACEMENT_PUZZLES };
}

/** The line on the result card. */
export function placementVerdict(solved: number, passed: boolean): MessageDescriptor {
  const total = PLACEMENT_PUZZLES;
  const need = PLACEMENT_PASS;
  if (passed) return msg`${solved} of ${total} solved. You can skip ahead: Advanced training is now your next step.`;
  return msg`${solved} of ${total} solved. You need ${need} to skip ahead. The chess school will get you there, and you can try again any time.`;
}
