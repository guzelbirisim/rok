import { describe, expect, it } from 'vitest';
import { difficultyOf, endingText, formatCountdown, formatDuration } from './daily';

describe('difficultyOf', () => {
  it('ramps from Monday to Sunday', () => {
    expect(difficultyOf('2026-12-07')).toEqual({ weekday: 'Monday', label: 'Warm-up', stars: 1 });
    expect(difficultyOf('2026-12-10')).toMatchObject({ weekday: 'Thursday', stars: 4 });
    expect(difficultyOf('2026-12-13')).toEqual({ weekday: 'Sunday', label: 'Boss level', stars: 7 });
  });
});

describe('formatDuration', () => {
  it('shows minutes and seconds, hours when needed', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(252_999)).toBe('4:12');
    expect(formatDuration(3_723_000)).toBe('1:02:03');
  });
});

describe('formatCountdown', () => {
  it('keeps the two biggest units', () => {
    expect(formatCountdown(5 * 3_600_000 + 12 * 60_000 + 5_000)).toBe('5h 12m');
    expect(formatCountdown(12 * 60_000 + 30_000)).toBe('12m 30s');
    expect(formatCountdown(44_100)).toBe('45s');
    expect(formatCountdown(-5)).toBe('0s');
  });
});

describe('endingText', () => {
  it('says how it ended', () => {
    expect(endingText('computer-resigned')).toBe('The computer gave up!');
    expect(endingText('move-limit')).toBe('Out of moves');
  });
});
