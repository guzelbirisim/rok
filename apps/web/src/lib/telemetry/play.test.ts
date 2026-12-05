import { type SessionView, telemetryEventSchema } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { gameEndProps, gameStartProps, pliesOf, reasonSlug, setupProps, timePreset } from './play';

const ENVELOPE = {
  t: 1,
  seq: 0,
  sid: 'a'.repeat(32),
  v: 'dev',
  surface: 'discord',
  platform: 'desktop',
  layout: 'focused',
  vw: 1000,
  vh: 560,
  lang: 'en',
  reducedMotion: false,
  launch: 'normal',
} as const;
const valid = (name: string, props: object) => telemetryEventSchema.safeParse({ ...ENVELOPE, name, ...props }).error;

const user = (id: string) => ({ id, name: `Player ${id}`, avatarUrl: null });

/** A finished standard game seen by its winner; only the fields the mappers read are real. */
const view = {
  id: 'sess1',
  mode: 'standard',
  config: { timeControl: { initialMs: 180_000, incrementMs: 2000 }, color: 'random' },
  status: 'finished',
  seats: [
    { id: 'w', team: 'white', user: user('123456789012345678') },
    { id: 'b', team: 'black', user: user('876543210987654321') },
  ],
  yourSeats: ['w'],
  result: { kind: 'win', winners: ['white'], reason: 'checkmate' },
  startedAt: 1_000_000,
  endedAt: 1_000_000 + 7 * 60_000,
  game: { moves: Array.from({ length: 47 }, () => ({})) },
} as unknown as SessionView;

describe('play mappers', () => {
  it('names time controls by preset', () => {
    expect(timePreset({ initialMs: 180_000, incrementMs: 2000 })).toBe('3+2');
    expect(timePreset(null)).toBe('untimed');
    expect(timePreset({ initialMs: 30_000, incrementMs: 0 })).toBe('custom');
    expect(timePreset(undefined)).toBeUndefined();
  });

  it('turns reasons into short codes', () => {
    expect(reasonSlug('fifty-move')).toBe('fifty-move');
    expect(reasonSlug('computerResigned')).toBe('computer-resigned');
    expect(reasonSlug('Player 123456789012345678 left')).toBe('other');
  });

  it('counts plies for every view shape', () => {
    expect(pliesOf({ ply: 12 })).toBe(12);
    expect(pliesOf({ moves: [1, 2, 3] })).toBe(3);
    expect(pliesOf({ boards: { a: { moves: [1, 2] }, b: { moves: [1] } } })).toBe(3);
    expect(pliesOf({ boards: [{ moves: [1] }, { moves: [] }] })).toBe(1);
    expect(pliesOf(null)).toBe(0);
  });

  it('builds game_start, game_end and setup_change the schema accepts, with no ids or names', () => {
    const start = gameStartProps(view);
    expect(start).toEqual({ mode: 'standard', time: '3+2', seats: 2, botLevel: undefined });
    expect(valid('game_start', start)).toBeUndefined();

    const end = gameEndProps(view, 'win');
    expect(end).toEqual({ mode: 'standard', reason: 'checkmate', outcome: 'win', duration: 300, plies: 40 });
    expect(valid('game_end', end)).toBeUndefined();
    expect(valid('game_end', gameEndProps(view, 'watched'))).toBeUndefined();
    expect(valid('game_end', gameEndProps(view, 'aborted'))).toBeUndefined();

    const setup = setupProps({ mode: 'standard', config: { timeControl: null, color: 'black' } });
    expect(setup).toEqual({ mode: 'standard', time: 'untimed', color: 'black' });
    expect(valid('setup_change', setup)).toBeUndefined();

    const sent = JSON.stringify([start, end, setup]);
    expect(sent).not.toMatch(/\d{17,20}/);
    expect(sent).not.toContain('Player');
  });
});
