import type { PairingView, PublicUser } from '@rok/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { i18nIn } from '@/lib/i18n/testing';
import { crossCell, formatCountdown, formatPoints, roomStanding, startTimeLabel } from './format';

const user = (id: string): PublicUser => ({ id, name: id, avatarUrl: '' });
const pairing = (white: string, black: string, patch: Partial<PairingView> = {}): PairingView => ({
  id: `${white}${black}`,
  round: 1,
  white: user(white),
  black: user(black),
  sessionId: null,
  result: null,
  forfeit: false,
  startedAt: 0,
  endedAt: null,
  ...patch,
});

describe('tournament formatting', () => {
  it('writes half points as ½', () => {
    expect([0, 0.5, 1, 2.5].map(formatPoints)).toEqual(['0', '½', '1', '2½']);
  });

  it('counts down without going negative', () => {
    expect(formatCountdown(65_000)).toBe('1:05');
    expect(formatCountdown(3_723_000)).toBe('1:02:03');
    expect(formatCountdown(-5)).toBe('0:00');
  });

  it('reads crosstable cells from either side of the board', () => {
    const pairings = [
      pairing('a', 'b', { result: 'black', sessionId: 's1' }),
      pairing('c', 'a', { result: 'draw', forfeit: true }),
      pairing('b', 'c', { sessionId: 's3' }),
    ];
    expect(crossCell(pairings, 'a', 'b')).toMatchObject({ score: '0', live: false });
    expect(crossCell(pairings, 'b', 'a')).toMatchObject({ score: '1' });
    expect(crossCell(pairings, 'a', 'c')).toMatchObject({ score: '½', forfeit: true });
    expect(crossCell(pairings, 'c', 'b')).toMatchObject({ score: null, live: true, sessionId: 's3' });
    expect(crossCell([], 'a', 'b')).toMatchObject({ score: null, live: false });
  });
});

describe('tournament room standing', () => {
  it('only lets you join once you are in a room of its community and have the snapshot', () => {
    expect(roomStanding('w:abcd', null, false)).toEqual({ ready: false, elsewhere: false, switchCode: 'abcd' });
    expect(roomStanding('w:abcd', 'w:abcd', false)).toMatchObject({ ready: true, elsewhere: false });
    // Any launch of Rok in any channel of the server.
    expect(roomStanding('guild-1', 'guild-1', true)).toEqual({ ready: true, elsewhere: false, switchCode: null });
  });

  it('offers a switch from another website room, but not inside Discord', () => {
    expect(roomStanding('w:abcd', 'w:zzzz', false)).toEqual({ ready: false, elsewhere: true, switchCode: 'abcd' });
    expect(roomStanding('w:abcd', 'guild-1', true)).toEqual({ ready: false, elsewhere: true, switchCode: null });
    expect(roomStanding('guild-1', 'w:zzzz', false)).toEqual({ ready: false, elsewhere: true, switchCode: null });
    expect(roomStanding('guild-1', 'guild-2', true)).toEqual({ ready: false, elsewhere: true, switchCode: null });
  });
});

describe('startTimeLabel', () => {
  // Wednesday 2 December 2026, 12:00 local time.
  const now = new Date(2026, 11, 2, 12, 0).getTime();
  let en: Awaited<ReturnType<typeof i18nIn>>;
  beforeAll(async () => {
    en = await i18nIn('en');
  });

  it('counts down within the hour', () => {
    expect(startTimeLabel(now + 245_000, now, en)).toBe('In 4:05');
  });

  it('shows the time later today and the weekday after that', () => {
    expect(startTimeLabel(new Date(2026, 11, 2, 18, 0).getTime(), now, en)).toBe('18:00');
    expect(startTimeLabel(new Date(2026, 11, 6, 18, 5).getTime(), now, en)).toBe('Sun 18:05');
  });
});
