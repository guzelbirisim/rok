import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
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
    expect(inEnglish(placementVerdict(6, true))).toBe('6 of 6 solved. You can skip ahead: Advanced training is now your next step.');
    expect(inEnglish(placementVerdict(3, false))).toContain('You need 5 to skip ahead. The chess school will get you there');
  });
});
