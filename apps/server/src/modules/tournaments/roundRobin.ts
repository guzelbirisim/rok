import { type Game, opponentOf, resultFor } from './scoring';

export interface ScheduledGame {
  white: string;
  /** Null: `white` has a bye this round. */
  black: string | null;
}

/** Rounds a round robin of `count` players takes: everyone meets everyone once. */
export function roundCount(count: number): number {
  return count % 2 === 0 ? count - 1 : count;
}

/**
 * Everyone meets everyone once, by the circle method
 * (https://en.wikipedia.org/wiki/Round-robin_tournament#Circle_method): the first seed stays put
 * while the others rotate one place per round. With an odd count a phantom player joins, and whoever meets the
 * phantom has a bye. Colors go to whoever has had white less often (then whoever had black last),
 * which keeps everyone within one game of even and never gives anyone three of a color in a row.
 * `players` are in seed order.
 */
export function roundRobinSchedule(players: readonly string[]): ScheduledGame[][] {
  const slots: (string | null)[] = players.length % 2 === 0 ? [...players] : [...players, null];
  const m = slots.length;
  const balance = new Map<string, number>();
  const last = new Map<string, 'white' | 'black'>();
  const rounds: ScheduledGame[][] = [];
  for (let r = 0; r < m - 1; r++) {
    const order = [slots[0] ?? null, ...Array.from({ length: m - 1 }, (_, k) => slots[1 + ((k + r) % (m - 1))] ?? null)];
    const games: ScheduledGame[] = [];
    for (let i = 0; i < m / 2; i++) {
      const a = order[i] ?? null;
      const b = order[m - 1 - i] ?? null;
      if (a === null || b === null) {
        const player = a ?? b;
        if (player !== null) games.push({ white: player, black: null });
        continue;
      }
      const da = balance.get(a) ?? 0;
      const db = balance.get(b) ?? 0;
      let aWhite: boolean;
      if (da !== db) aWhite = da < db;
      else if (last.get(a) !== last.get(b)) aWhite = last.get(a) === 'black' || last.get(b) === 'white';
      else aWhite = (r + i) % 2 === 0;
      const [white, black] = aWhite ? [a, b] : [b, a];
      balance.set(white, (balance.get(white) ?? 0) + 1);
      balance.set(black, (balance.get(black) ?? 0) - 1);
      last.set(white, 'white');
      last.set(black, 'black');
      games.push({ white, black });
    }
    // Byes last, so boards read in order.
    rounds.push(games.sort((x, y) => Number(x.black === null) - Number(y.black === null)));
  }
  return rounds;
}

const POINTS = { win: 1, draw: 0.5, loss: 0 } as const;

export interface RoundRobinScore {
  points: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  sonnebornBerger: number;
}

function pointsOf(player: string, games: readonly Game[], among?: ReadonlySet<string>): number {
  let points = 0;
  for (const game of games) {
    const opponent = opponentOf(game, player);
    if (among && (opponent === null || !among.has(opponent))) continue;
    const result = resultFor(game, player);
    if (result) points += POINTS[result];
  }
  return points;
}

/**
 * Standings: points (1, 1/2, 0), then Sonneborn-Berger (the points of every opponent you beat,
 * plus half of those you drew), then head-to-head (points in the games among the players still
 * tied), then seed. See https://en.wikipedia.org/wiki/Sonneborn%E2%80%93Berger_score and
 * https://en.wikipedia.org/wiki/Tie-breaking_in_Swiss-system_tournaments (direct encounter).
 * `players` are in seed order; `games` are all pairings so far.
 */
export function roundRobinStandings(players: readonly string[], games: readonly Game[]): { id: string; score: RoundRobinScore }[] {
  const scores = new Map<string, RoundRobinScore>();
  for (const id of players) {
    const score: RoundRobinScore = { points: 0, games: 0, wins: 0, draws: 0, losses: 0, sonnebornBerger: 0 };
    for (const game of games) {
      const result = resultFor(game, id);
      if (!result) continue;
      score.games++;
      score.points += POINTS[result];
      if (result === 'win') score.wins++;
      else if (result === 'draw') score.draws++;
      else score.losses++;
    }
    scores.set(id, score);
  }
  for (const id of players) {
    const score = scores.get(id);
    if (!score) continue;
    for (const game of games) {
      const result = resultFor(game, id);
      const opponent = opponentOf(game, id);
      if (!result || opponent === null) continue;
      score.sonnebornBerger += POINTS[result] * (scores.get(opponent)?.points ?? 0);
    }
  }
  const scoreOf = (id: string) => scores.get(id) ?? { points: 0, games: 0, wins: 0, draws: 0, losses: 0, sonnebornBerger: 0 };
  const sorted = players
    .map((id, seed) => ({ id, seed, score: scoreOf(id) }))
    .sort((a, b) => b.score.points - a.score.points || b.score.sonnebornBerger - a.score.sonnebornBerger || a.seed - b.seed);

  // Head-to-head inside each group still tied on points and Sonneborn-Berger.
  const result: typeof sorted = [];
  for (let start = 0; start < sorted.length; ) {
    const first = sorted[start];
    if (!first) break;
    let end = start + 1;
    while (end < sorted.length) {
      const next = sorted[end];
      if (!next || next.score.points !== first.score.points || next.score.sonnebornBerger !== first.score.sonnebornBerger) break;
      end++;
    }
    const group = sorted.slice(start, end);
    const ids = new Set(group.map((g) => g.id));
    const h2h = new Map(group.map((g) => [g.id, pointsOf(g.id, games, ids)]));
    result.push(...group.sort((a, b) => (h2h.get(b.id) ?? 0) - (h2h.get(a.id) ?? 0) || a.seed - b.seed));
    start = end;
  }
  return result.map(({ id, score }) => ({ id, score }));
}
