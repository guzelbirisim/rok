import { describe, expect, it } from 'vitest';
import { type ArenaCandidate, arenaScore, arenaStandings, colors, history, pairArena } from './arena';
import type { Game } from './scoring';

const won = (white: string, black: string): Game => ({ white, black, result: 'white' });
const drew = (white: string, black: string): Game => ({ white, black, result: 'draw' });

const candidate = (id: string, points: number, patch: Partial<ArenaCandidate> = {}): ArenaCandidate => ({
  id,
  points,
  lastOpponent: null,
  colorBalance: 0,
  lastColor: null,
  ...patch,
});

describe('arena scoring', () => {
  it('doubles every game after two wins in a row until a game is not won', () => {
    // a: W W W D W L W W
    const games = [won('a', 'x'), won('a', 'x'), won('a', 'x'), drew('a', 'x'), won('a', 'x'), won('x', 'a'), won('a', 'x'), won('a', 'x')];
    const score = arenaScore('a', games);
    expect(score.sheet.map((e) => e.points)).toEqual([2, 2, 4, 2, 2, 0, 2, 2]);
    expect(score.sheet.map((e) => e.fire)).toEqual([false, false, true, true, false, false, false, false]);
    expect(score).toMatchObject({ points: 16, games: 8, wins: 6, draws: 1, losses: 1, onFire: true });
    expect(arenaScore('x', games)).toMatchObject({ points: 3, wins: 1, draws: 1, losses: 6, onFire: false });
  });

  it("ignores aborted games and other players' games, and counts a double forfeit as a loss", () => {
    const games: Game[] = [
      won('a', 'b'),
      { white: 'a', black: 'c', result: 'aborted' },
      won('a', 'b'),
      { white: 'a', black: 'b', result: 'doubleForfeit' },
      won('b', 'c'),
      { white: 'a', black: 'c', result: null },
    ];
    expect(arenaScore('a', games)).toMatchObject({ points: 4, games: 3, wins: 2, losses: 1, onFire: false });
  });

  it('ranks by points, then fewer games, then join order', () => {
    const games = [won('c', 'd'), won('d', 'b'), won('b', 'e'), drew('e', 'a'), drew('a', 'e')];
    // a: 2 points in 2 games; b: 2 in 2; c: 2 in 1; d: 2 in 2; e: 2 in 3.
    expect(arenaStandings(['a', 'b', 'c', 'd', 'e'], games).map((s) => s.id)).toEqual(['c', 'a', 'b', 'd', 'e']);
  });
});

const ids = (players: readonly ArenaCandidate[]) => players.map((p) => p.id);

describe('arena pairing', () => {
  it('pairs the closest scores, best ranked first', () => {
    const free = [candidate('a', 10), candidate('b', 9), candidate('c', 4), candidate('d', 3)];
    expect(pairArena(free, ids(free), () => 0)).toEqual([
      { white: 'a', black: 'b' },
      { white: 'c', black: 'd' },
    ]);
  });

  it("doesn't pair players who just met, and leaves an odd one out waiting", () => {
    const free = [candidate('a', 4, { lastOpponent: 'b' }), candidate('b', 4, { lastOpponent: 'a' }), candidate('c', 0)];
    expect(pairArena(free, ids(free), () => 0)).toEqual([{ white: 'a', black: 'c' }]);
    expect(pairArena(free.slice(0, 2), ids(free), () => 0)).toEqual([]);
    expect(pairArena(free.slice(0, 2), ids(free.slice(0, 2)), () => 0)).toEqual([{ white: 'a', black: 'b' }]);
  });

  it('allows a rematch when a block leaves nobody else', () => {
    // a blocked c; a met b, then b met c.
    const free = [
      candidate('a', 2, { lastOpponent: 'b' }),
      candidate('b', 2, { lastOpponent: 'c' }),
      candidate('c', 0, { lastOpponent: 'b' }),
    ];
    const apart = (x: string, y: string) => [x, y].sort().join() === 'a,c';
    expect(pairArena(free, ids(free), () => 0, apart)).toEqual([{ white: 'a', black: 'b' }]);
  });

  it('gives white to whoever had it less, then to whoever had black last, then by coin', () => {
    expect(colors(candidate('a', 0, { colorBalance: 1 }), candidate('b', 0), () => 0)).toEqual({ white: 'b', black: 'a' });
    expect(colors(candidate('a', 0, { lastColor: 'white' }), candidate('b', 0, { lastColor: 'black' }), () => 0)).toEqual({
      white: 'b',
      black: 'a',
    });
    expect(colors(candidate('a', 0), candidate('b', 0), () => 0.9)).toEqual({ white: 'b', black: 'a' });
    expect(colors(candidate('a', 0), candidate('b', 0), () => 0.1)).toEqual({ white: 'a', black: 'b' });
  });

  it('remembers the last opponent and colors from history, aborted games included only as the last opponent', () => {
    const games: Game[] = [won('a', 'b'), won('c', 'a'), { white: 'a', black: 'd', result: 'aborted' }];
    expect(history('a', games)).toEqual({ lastOpponent: 'd', colorBalance: 0, lastColor: 'black' });
    expect(history('z', games)).toEqual({ lastOpponent: null, colorBalance: 0, lastColor: null });
  });
});
