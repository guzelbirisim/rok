import { describe, expect, it } from 'vitest';
import { clockLeft, formatClock } from './clock-format';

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

describe('clockLeft', () => {
  it('counts a running clock down from when its reading arrived, also when drawn later', () => {
    // A reading of 10:00 arrived at device time 1_000_000; a clock mounted 12 s later (stacked to wide).
    expect(formatClock(clockLeft(600_000, true, 1_000_000, 1_012_000))).toBe('9:48');
    expect(clockLeft(600_000, true, 1_000_000, 1_000_000)).toBe(600_000);
    expect(clockLeft(5_000, true, 1_000_000, 1_009_000)).toBe(0);
  });

  it('keeps a stopped clock at its reading', () => {
    expect(clockLeft(600_000, false, 1_000_000, 1_012_000)).toBe(600_000);
  });
});
