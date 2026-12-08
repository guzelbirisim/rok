import { describe, expect, it } from 'vitest';
import { busyTurns, LONG_WAIT_MS, shouldChime } from './turnChime';

describe('shouldChime', () => {
  it('stays quiet in a quick 1v1 the player is watching', () => {
    expect(shouldChime({ away: false, waitedMs: 3_000, busy: false })).toBe(false);
  });

  it('chimes when the player looked away, waited long, or several moves came between', () => {
    expect(shouldChime({ away: true, waitedMs: 1_000, busy: false })).toBe(true);
    expect(shouldChime({ away: false, waitedMs: LONG_WAIT_MS + 1, busy: false })).toBe(true);
    expect(shouldChime({ away: false, waitedMs: 1_000, busy: true })).toBe(true);
  });
});

describe('busyTurns', () => {
  const seat = (team: string, id: string | null) => ({ team, user: id ? { id } : null });

  it('is false against one opponent, even one playing several seats', () => {
    expect(busyTurns([seat('white', 'a'), seat('black', 'b')], new Set(['white']))).toBe(false);
    // Bughouse 2v1: the solo player sits in both of their team's seats.
    expect(busyTurns([seat('t1', 'a'), seat('t1', 'b'), seat('t2', 'c'), seat('t2', 'c')], new Set(['t1']))).toBe(false);
  });

  it('is true with two or more other players, and ignores open seats', () => {
    expect(busyTurns([seat('red', 'a'), seat('blue', 'b'), seat('yellow', 'c'), seat('green', null)], new Set(['red']))).toBe(true);
    expect(busyTurns([seat('host', 'h'), seat('friends', 'a'), seat('friends', 'b')], new Set(['host']))).toBe(true);
  });
});
