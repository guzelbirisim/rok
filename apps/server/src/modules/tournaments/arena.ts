import { ARENA_POINTS, type ArenaSheetEntry, type Color } from '@rok/shared';
import { type Game, opponentOf, resultFor } from './scoring';

/**
 * Arena rules, following lichess (https://lichess.org/tournament/help?system=arena): a win is 2
 * points, a draw 1, a loss 0. Two wins in a row put a player on fire: from then on every game
 * scores double (a win 4, a draw 2) until they fail to win. Aborted games don't count.
 */

export interface ArenaScore {
  points: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  sheet: ArenaSheetEntry[];
  /** The next game scores double. */
  onFire: boolean;
}

/** `games` are the finished games in the order they ended. */
export function arenaScore(player: string, games: readonly Game[]): ArenaScore {
  const score: ArenaScore = { points: 0, games: 0, wins: 0, draws: 0, losses: 0, sheet: [], onFire: false };
  let streak = 0;
  for (const game of games) {
    const result = resultFor(game, player);
    if (!result) continue;
    const fire = streak >= 2;
    const points = ARENA_POINTS[result] * (fire ? 2 : 1);
    score.sheet.push({ result, points, fire });
    score.points += points;
    score.games++;
    if (result === 'win') score.wins++;
    else if (result === 'draw') score.draws++;
    else score.losses++;
    streak = result === 'win' ? streak + 1 : 0;
  }
  score.onFire = streak >= 2;
  return score;
}

/** Each player's games, in the order given (one pass, so scoring a big arena stays linear in its games). */
export function gamesByPlayer(games: readonly Game[]): Map<string, Game[]> {
  const byPlayer = new Map<string, Game[]>();
  for (const game of games) {
    for (const id of [game.white, game.black]) {
      if (id === null) continue;
      const list = byPlayer.get(id);
      if (list) list.push(game);
      else byPlayer.set(id, [game]);
    }
  }
  return byPlayer;
}

/**
 * Ranking: points, then fewer games (the same points in fewer games is the better performance),
 * then who joined first. `players` are in join order.
 */
export function arenaStandings(players: readonly string[], games: readonly Game[]): { id: string; score: ArenaScore }[] {
  const byPlayer = gamesByPlayer(games);
  return players
    .map((id, order) => ({ id, order, score: arenaScore(id, byPlayer.get(id) ?? []) }))
    .sort((a, b) => b.score.points - a.score.points || a.score.games - b.score.games || a.order - b.order)
    .map(({ id, score }) => ({ id, score }));
}

export interface ArenaCandidate {
  id: string;
  points: number;
  /** Who they played last, to avoid an immediate rematch. */
  lastOpponent: string | null;
  /** Whites minus blacks so far. */
  colorBalance: number;
  lastColor: Color | null;
}

export interface ArenaPair {
  white: string;
  black: string;
}

/**
 * Pairs free players, best ranked first, each with the closest score still unpaired. Nobody meets
 * the player they just met while someone else in `reachable` (everyone free, or coming free soon)
 * is left for them; a player without a partner waits for the next one to come free.
 * `free` is in standings order. `apart` names pairs that must never meet (one blocked the other).
 */
export function pairArena(
  free: readonly ArenaCandidate[],
  reachable: readonly string[],
  random: () => number,
  apart: (a: string, b: string) => boolean = () => false,
): ArenaPair[] {
  const waitsForOthers = new Map(free.map((c) => [c.id, reachable.some((id) => id !== c.id && id !== c.lastOpponent && !apart(c.id, id))]));
  const tooSoon = (a: ArenaCandidate, b: ArenaCandidate) => a.lastOpponent === b.id && waitsForOthers.get(a.id);
  const paired = new Set<string>();
  const pairs: ArenaPair[] = [];
  for (const [i, a] of free.entries()) {
    if (paired.has(a.id)) continue;
    let best: ArenaCandidate | null = null;
    for (const b of free.slice(i + 1)) {
      if (paired.has(b.id)) continue;
      if (tooSoon(a, b) || tooSoon(b, a)) continue;
      if (apart(a.id, b.id)) continue;
      if (!best || Math.abs(a.points - b.points) < Math.abs(a.points - best.points)) best = b;
    }
    if (!best) continue;
    paired.add(a.id);
    paired.add(best.id);
    pairs.push(colors(a, best, random));
  }
  return pairs;
}

/** White goes to whoever has had fewer whites, then to whoever had black last, then by coin flip. */
export function colors(a: ArenaCandidate, b: ArenaCandidate, random: () => number): ArenaPair {
  let aWhite: boolean;
  if (a.colorBalance !== b.colorBalance) aWhite = a.colorBalance < b.colorBalance;
  else if (a.lastColor !== b.lastColor) aWhite = a.lastColor === 'black' || b.lastColor === 'white';
  else aWhite = random() < 0.5;
  return aWhite ? { white: a.id, black: b.id } : { white: b.id, black: a.id };
}

/** Last opponent, color balance and last color of `player` from their games in the order they started. */
export function history(player: string, games: readonly Game[]): Pick<ArenaCandidate, 'lastOpponent' | 'colorBalance' | 'lastColor'> {
  let lastOpponent: string | null = null;
  let colorBalance = 0;
  let lastColor: Color | null = null;
  for (const game of games) {
    if (game.white !== player && game.black !== player) continue;
    if (game.result === 'aborted') {
      // An aborted game wasn't played, but its players still shouldn't be paired straight back together.
      lastOpponent = opponentOf(game, player);
      continue;
    }
    lastColor = game.white === player ? 'white' : 'black';
    colorBalance += lastColor === 'white' ? 1 : -1;
    lastOpponent = opponentOf(game, player);
  }
  return { lastOpponent, colorBalance, lastColor };
}
