import { describe, expect, it } from 'vitest';
import { attemptOutcome, endingText, formatCountdown, formatDuration } from './daily';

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
    expect(endingText('computer-resigned')).toBe('The bot gave up!');
    expect(endingText('move-limit')).toBe('Out of moves');
  });
});

describe('attemptOutcome', () => {
  it('turns a finished quest into the board result for its marks', () => {
    expect(attemptOutcome({ status: 'won', ending: 'checkmate', termination: 'checkmate', color: 'black' })).toEqual({
      result: '0-1',
      termination: 'checkmate',
    });
    expect(attemptOutcome({ status: 'failed', ending: 'checkmated', termination: 'checkmate', color: 'white' })).toEqual({
      result: '0-1',
      termination: 'checkmate',
    });
    expect(attemptOutcome({ status: 'failed', ending: 'draw', termination: 'stalemate', color: 'white' })).toEqual({
      result: '1/2-1/2',
      termination: 'stalemate',
    });
  });

  it('has nothing to mark while playing or when the moves ran out', () => {
    expect(attemptOutcome({ status: 'playing', ending: null, termination: null, color: 'white' })).toBeNull();
    expect(attemptOutcome({ status: 'failed', ending: 'move-limit', termination: 'move-limit', color: 'white' })).toBeNull();
  });
});
