import { describe, expect, it } from 'vitest';
import { placementScore, placementVerdict } from './placement';

describe('placement grading', () => {
  it('passes at 5 clean solves of 6', () => {
    expect(placementScore(['solved', 'solved', 'solved', 'solved', 'solved', 'failed'])).toEqual({
      solved: 5,
      passed: true,
      finished: true,
    });
    expect(placementScore(['solved', 'solved', 'solved', 'solved', 'failed', 'failed'])).toEqual({
      solved: 4,
      passed: false,
      finished: true,
    });
  });

  it('counts a hinted solve as not solved and knows when it is unfinished', () => {
    expect(placementScore(['solved', 'hint'])).toEqual({ solved: 1, passed: false, finished: false });
  });

  it('says what to do next', () => {
    expect(placementVerdict(6, true)).toBe('6 of 6 solved. Advanced training is open!');
    expect(placementVerdict(3, false)).toContain('You need 5. The chess school will get you there');
  });
});
