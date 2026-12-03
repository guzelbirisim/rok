import { describe, expect, it } from 'vitest';
import { roundCount, roundRobinSchedule, roundRobinStandings } from './roundRobin';
import type { Game } from './scoring';

const players = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe('round robin schedule', () => {
  for (let n = 3; n <= 10; n++) {
    it(`has everyone meet everyone once with balanced colors (${n} players)`, () => {
      const ids = players(n);
      const rounds = roundRobinSchedule(ids);
      expect(rounds).toHaveLength(roundCount(n));

      const met = new Set<string>();
      const colors = new Map(ids.map((id) => [id, ''] as [string, string]));
      const byes = new Map(ids.map((id) => [id, 0] as [string, number]));
      for (const round of rounds) {
        const seen = round.flatMap((g) => (g.black === null ? [g.white] : [g.white, g.black]));
        expect([...seen].sort()).toEqual([...ids].sort());
        for (const g of round) {
          if (g.black === null) {
            byes.set(g.white, (byes.get(g.white) ?? 0) + 1);
            continue;
          }
          const key = [g.white, g.black].sort().join('-');
          expect(met.has(key)).toBe(false);
          met.add(key);
          colors.set(g.white, `${colors.get(g.white)}W`);
          colors.set(g.black, `${colors.get(g.black)}B`);
        }
      }
      expect(met.size).toBe((n * (n - 1)) / 2);
      for (const id of ids) {
        const seq = colors.get(id) ?? '';
        const whites = [...seq].filter((c) => c === 'W').length;
        expect(Math.abs(whites - (seq.length - whites))).toBeLessThanOrEqual(n % 2 === 0 ? 1 : 0);
        expect(seq).not.toMatch(/WWW|BBB/);
        expect(byes.get(id)).toBe(n % 2 === 0 ? 0 : 1);
      }
    });
  }

  it('is deterministic for a seed order', () => {
    expect(roundRobinSchedule(players(6))).toEqual(roundRobinSchedule(players(6)));
    expect(roundRobinSchedule(['a', 'b', 'c', 'd'])[0]).toEqual([
      { white: 'a', black: 'd' },
      { white: 'c', black: 'b' },
    ]);
  });
});

/** "abw": a (white) vs b, white won. Results: w, b, d (draw). */
const games = (spec: string): Game[] =>
  spec.split(' ').map((g) => ({
    white: g[0] ?? '',
    black: g[1] ?? '',
    result: g[2] === 'w' ? 'white' : g[2] === 'b' ? 'black' : 'draw',
  }));

describe('round robin standings', () => {
  it('scores 1, 1/2, 0 and breaks ties by Sonneborn-Berger', () => {
    const standings = roundRobinStandings(['a', 'b', 'c', 'd'], games('abd acw adb bcw bdd cdd'));
    // a 1.5, b 2, c 0.5, d 2. SB: b = 1.5/2 + 0.5 + 2/2 = 2.25, d = 1.5 + 2/2 + 0.5/2 = 2.75.
    expect(standings.map((s) => [s.id, s.score.points, s.score.sonnebornBerger])).toEqual([
      ['d', 2, 2.75],
      ['b', 2, 2.25],
      ['a', 1.5, 1.5],
      ['c', 0.5, 1],
    ]);
    expect(standings[0]?.score).toMatchObject({ games: 3, wins: 1, draws: 2, losses: 0 });
  });

  it('breaks a tie in points and Sonneborn-Berger by the game between them', () => {
    const standings = roundRobinStandings(['a', 'b', 'c', 'd', 'e'], games('abw acw adb aed bcw bdd bed cdw cew dew'));
    expect(standings.map((s) => [s.id, s.score.points, s.score.sonnebornBerger])).toEqual([
      ['d', 2.5, 4.5],
      ['a', 2.5, 4.5],
      ['b', 2, 3.75],
      ['c', 2, 3.5],
      ['e', 1, 2.25],
    ]);
  });

  it('falls back to seed order, and leaves byes, aborted and unfinished games out', () => {
    const list: Game[] = [
      { white: 'a', black: null, result: 'bye' },
      { white: 'b', black: 'c', result: 'aborted' },
      { white: 'c', black: 'b', result: null },
    ];
    expect(roundRobinStandings(['c', 'a', 'b'], list).map((s) => [s.id, s.score.games])).toEqual([
      ['c', 0],
      ['a', 0],
      ['b', 0],
    ]);
  });

  it('counts a double forfeit as a loss for both', () => {
    const standings = roundRobinStandings(['a', 'b', 'c'], [{ white: 'a', black: 'b', result: 'doubleForfeit' }, ...games('acw')]);
    expect(standings.map((s) => [s.id, s.score.points, s.score.losses])).toEqual([
      ['a', 1, 1],
      ['b', 0, 1],
      ['c', 0, 1],
    ]);
  });
});
