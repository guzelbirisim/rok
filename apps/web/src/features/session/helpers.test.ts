import { msg } from '@lingui/core/macro';
import type { SeatView, SessionView } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { clockAtReceipt, nextClockOffset } from './clockMath';
import { jumpStillWanted } from './jump';
import { bannerFor, outcomeFor, reasonText } from './outcome';
import { roomRefOfId, tableRoomState } from './sessionRoom';
import { defaultTeamLabel, seatTeams } from './teams';
import { isOlderView } from './viewOrder';

describe('clock math', () => {
  it('keeps the smallest receive lag as the offset', () => {
    let offset = nextClockOffset(null, 1_000, 900);
    expect(offset).toBe(100);
    offset = nextClockOffset(offset, 2_000, 1_960);
    expect(offset).toBe(40);
    expect(nextClockOffset(offset, 3_000, 2_500)).toBe(40);
  });

  it('charges a running clock only for delay beyond the fastest delivery, whatever the device clock says', () => {
    // Device clock 5 s ahead of the server; this view took 300 ms longer than the fastest one.
    const offset = 5_040;
    expect(clockAtReceipt(10_000, true, 105_340, 100_000, offset)).toBe(9_700);
    expect(clockAtReceipt(10_000, false, 105_340, 100_000, offset)).toBe(10_000);
    expect(clockAtReceipt(100, true, 200_000, 100_000, 0)).toBe(0);
  });
});

const seat = (id: string, team: string, userId: string | null, connected = true): SeatView => ({
  id,
  team,
  role: 'player',
  label: id,
  clock: id,
  user: userId ? { id: userId, name: `n${userId}`, avatarUrl: '' } : null,
  ready: false,
  connected,
});

type Picked = Pick<SessionView, 'seats' | 'yourSeats' | 'result' | 'status' | 'flagPending'>;
const session = (over: Partial<Picked>): Picked => ({
  status: 'active',
  seats: [seat('white', 'white', 'a'), seat('black', 'black', 'b')],
  yourSeats: ['white'],
  result: null,
  flagPending: null,
  ...over,
});

describe('outcome', () => {
  it('reads wins, losses, draws and aborts from the viewer side', () => {
    const win = { kind: 'win' as const, winners: ['white'], reason: 'checkmate' };
    expect(outcomeFor(session({ result: win }))).toBe('win');
    expect(outcomeFor(session({ result: win, yourSeats: ['black'] }))).toBe('loss');
    expect(outcomeFor(session({ result: win, yourSeats: [] }))).toBe('watched');
    expect(outcomeFor(session({ result: { kind: 'draw', winners: [], reason: 'agreement' } }))).toBe('draw');
    expect(outcomeFor(session({ result: { kind: 'aborted', winners: [], reason: 'aborted' } }))).toBe('aborted');
    expect(outcomeFor(session({}))).toBeNull();
  });

  it('describes known reasons and passes others through', () => {
    expect(inEnglish(reasonText('timeout'))).toBe('on time');
    expect(inEnglish(reasonText('king-captured'))).toBe('king captured');
    expect(inEnglish(reasonText('king-captured', { 'king-captured': msg`by taking the king` }))).toBe('by taking the king');
    expect(inEnglish(reasonText('timeout', { explosion: msg`by blowing up the king` }))).toBe('on time');
  });
});

describe('banner', () => {
  it('tracks waiting, turns, absent opponents and spectators', () => {
    expect(bannerFor(session({ status: 'waiting', seats: [seat('a', 'a', 'x'), seat('b', 'b', null)] }), [], 2)).toEqual({
      kind: 'waiting',
      missing: 1,
    });
    expect(bannerFor(session({}), ['white'], 2)).toEqual({ kind: 'your-turn' });
    expect(bannerFor(session({}), ['black'], 2)).toEqual({ kind: 'their-turn' });
    expect(bannerFor(session({ seats: [seat('white', 'white', 'a'), seat('black', 'black', 'b', false)] }), ['white'], 2)).toEqual({
      kind: 'opponent-away',
      name: 'nb',
    });
    expect(bannerFor(session({ yourSeats: [] }), ['white'], 2)).toEqual({ kind: 'watching' });
    expect(bannerFor(session({ status: 'finished' }), [], 2)).toEqual({ kind: 'over' });
    const flagPending = { flagged: 'black', decidedBy: ['white'], deadlineAt: 0 };
    expect(bannerFor(session({ flagPending }), ['white'], 2)).toEqual({ kind: 'paused' });
    expect(bannerFor(session({ flagPending, yourSeats: [] }), [], 2)).toEqual({ kind: 'paused' });
  });
});

describe('table room', () => {
  it('maps room ids back to refs', () => {
    expect(roomRefOfId('w:ab12')).toEqual({ kind: 'web', code: 'ab12' });
    expect(roomRefOfId('d:123')).toEqual({ kind: 'discord', instanceId: '123' });
    expect(roomRefOfId(null)).toBeNull();
  });

  it('lets you sit only once present in the table room, joining website rooms by itself', () => {
    expect(tableRoomState('w:ab12', 'w:ab12', false)).toBe('here');
    expect(tableRoomState('w:ab12', null, false)).toBe('joining');
    expect(tableRoomState('w:ab12', 'w:other', false)).toBe('joining');
    expect(tableRoomState('d:1', 'd:2', true)).toBe('elsewhere');
    expect(tableRoomState('w:ab12', 'd:2', true)).toBe('elsewhere');
    expect(tableRoomState(null, null, false)).toBe('here');
  });
});

describe('teams', () => {
  it('groups seats by team in seat order and names teams', () => {
    const seats = [seat('white-1', 'white', 'a'), seat('black-1', 'black', null), seat('white-2', 'white', null)];
    expect(seatTeams(seats).map((g) => [g.team, g.seats.map((s) => s.id)])).toEqual([
      ['white', ['white-1', 'white-2']],
      ['black', ['black-1']],
    ]);
    expect(inEnglish(defaultTeamLabel('white'))).toBe('White');
    expect(inEnglish(defaultTeamLabel('team-a'))).toBe('Team a');
  });
});

describe('view order', () => {
  it('drops a reply older than the snapshot it raced, even with the same rev', () => {
    // A move reply (seq 10) arrives after the subscription showed the opponent leaving (seq 11).
    expect(isOlderView({ seq: 10 }, { seq: 11 })).toBe(true);
    expect(isOlderView({ seq: 11 }, { seq: 11 })).toBe(false);
    expect(isOlderView({ seq: 12 }, { seq: 11 })).toBe(false);
  });
});

describe('automatic jumps', () => {
  it('land only if the user stayed put and nothing else navigated first', () => {
    const start = { href: '/play?room=a', intent: 3 };
    expect(jumpStillWanted(start, { href: '/play?room=a', intent: 3 })).toBe(true);
    expect(jumpStillWanted(start, { href: '/games', intent: 3 })).toBe(false);
    expect(jumpStillWanted(start, { href: '/play?room=a', intent: 4 })).toBe(false);
  });
});
