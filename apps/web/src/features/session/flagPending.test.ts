import type { SeatView, SessionView } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { flagCopy, flagRole, secondsLeft } from './flagPending';

const seat = (id: string, team: string, clock: string, name: string | null): SeatView => ({
  id,
  team,
  role: 'player',
  label: id,
  clock,
  user: name ? { id: name, name, avatarUrl: '' } : null,
  ready: true,
  connected: true,
});

/** Hand and brain: two players share each team's clock. */
const SEATS = [
  seat('white-brain', 'white', 'white', 'ann'),
  seat('white-hand', 'white', 'white', 'ben'),
  seat('black-brain', 'black', 'black', 'cat'),
  seat('black-hand', 'black', 'black', 'dan'),
];

const paused = (yourSeats: string[]): Pick<SessionView, 'seats' | 'yourSeats' | 'flagPending'> => ({
  seats: SEATS,
  yourSeats,
  flagPending: { flagged: 'black', decidedBy: ['white'], deadlineAt: 0 },
});

describe('pending flag', () => {
  it('tells the winners, the side out of time and spectators apart', () => {
    expect(flagRole(paused(['white-hand']))).toBe('decide');
    expect(flagRole(paused(['black-brain']))).toBe('flagged');
    expect(flagRole(paused([]))).toBe('watch');
    expect(flagRole({ ...paused(['white-hand']), flagPending: null })).toBeNull();
  });

  it('names the whole team on a shared clock', () => {
    expect(flagCopy(paused(['white-hand']), 'decide').title).toBe("Time's up for cat & dan");
    expect(flagCopy(paused(['black-hand']), 'flagged').text).toBe('ann & ben can let you keep playing.');
    expect(flagCopy(paused([]), 'watch').text).toBe('Waiting for ann & ben.');
  });

  it('counts the time to decide down from the view, minus delivery delay beyond the fastest', () => {
    // Device clock 5 s ahead; this view took 300 ms longer than the fastest one.
    expect(secondsLeft(130_000, 100_000, 105_340, 5_040, 105_340)).toBe(30);
    expect(secondsLeft(130_000, 100_000, 105_340, 5_040, 115_340)).toBe(20);
    expect(secondsLeft(130_000, 100_000, 105_340, 5_040, 200_000)).toBe(0);
  });
});
