import { describe, expect, it } from 'vitest';
import { formatClock } from './clock-format';

describe('formatClock', () => {
  it('shows minutes and seconds', () => {
    expect(formatClock(5 * 60_000)).toBe('5:00');
    expect(formatClock(65_000)).toBe('1:05');
    expect(formatClock(10_000)).toBe('0:10');
  });

  it('rounds seconds down so the clock never shows more time than is left', () => {
    expect(formatClock(59_999)).toBe('0:59');
  });

  it('shows tenths under ten seconds', () => {
    expect(formatClock(9_999)).toBe('0:09.9');
    expect(formatClock(4_250)).toBe('0:04.2');
    expect(formatClock(0)).toBe('0:00.0');
  });

  it('treats negative time as zero', () => {
    expect(formatClock(-500)).toBe('0:00.0');
  });

  it('adds hours for long games', () => {
    expect(formatClock(3_600_000 + 2 * 60_000 + 3_000)).toBe('1:02:03');
  });
});
