import type { I18n } from '@lingui/core';
import type { CommunityPlay } from './schema';

// What Rok's daily report tells about a community's day. Pure, so it can be tested in every language.

export type TournamentPlay = Extract<CommunityPlay, { kind: 'tournament' }>;

/** How a player shows in a post: a bold name, or a mention. */
export type NameOf = (userId: string) => string;

/** Discord markdown would style names like "_x_"; show them as typed. */
export const plain = (text: string) => text.replace(/[\\*_~`|>[\]]/g, (c) => `\\${c}`);

/** "**Alice**", shown as typed. */
export const bold = (text: string) => `**${plain(text)}**`;

/** How a finished tournament went: "🏆 **Alice** won the round robin **Club night**". */
export function tournamentLine(i18n: I18n, play: TournamentPlay, name: NameOf): string {
  const values = { name: bold(play.name), winner: play.winnerId ? name(play.winnerId) : '' };
  const arena = play.format === 'arena';
  if (play.winnerId)
    return `🏆 ${arena ? i18n._('{winner} won the arena {name}', values) : i18n._('{winner} won the round robin {name}', values)}`;
  return `🏁 ${arena ? i18n._('The arena {name} is over', values) : i18n._('The round robin {name} is over', values)}`;
}

export interface DayStats {
  games: number;
  /** Everyone who played a game. */
  players: number;
  /** Most wins first, at most three; ties go to who got there first. */
  winners: { id: string; wins: number }[];
  /** The most wins in a row anyone had (2 or more), else null. */
  streak: { id: string; wins: number } | null;
  /** Tournaments that finished. */
  finished: TournamentPlay[];
}

/** What a community's day added up to; `plays` oldest first. */
export function dayStats(plays: readonly CommunityPlay[]): DayStats {
  const players = new Set<string>();
  const wins = new Map<string, number>();
  const runs = new Map<string, number>();
  let streak: DayStats['streak'] = null;
  let games = 0;
  const finished: TournamentPlay[] = [];
  for (const play of plays) {
    if (play.kind === 'tournament') {
      if (play.event === 'finished') finished.push(play);
      continue;
    }
    games++;
    const winners = play.result === 'win' ? play.winners : [];
    for (const id of winners) {
      players.add(id);
      wins.set(id, (wins.get(id) ?? 0) + 1);
      const run = (runs.get(id) ?? 0) + 1;
      runs.set(id, run);
      if (run >= 2 && run > (streak?.wins ?? 0)) streak = { id, wins: run };
    }
    for (const id of play.result === 'win' ? play.others : [...play.winners, ...play.others]) {
      players.add(id);
      runs.set(id, 0);
    }
  }
  // A stable sort keeps first-win order among ties.
  const top = [...wins].map(([id, n]) => ({ id, wins: n })).sort((a, b) => b.wins - a.wins);
  return { games, players: players.size, winners: top.slice(0, 3), streak, finished };
}

/** What the daily report's podium picture shows. */
export interface Podium {
  games: number;
  players: number;
  /** The day's top winners in order; equal wins share a rank (4, 4, 2 wins: ranks 1, 1, 3). */
  places: { id: string; wins: number; rank: number }[];
  streak: DayStats['streak'];
  /** The last finished tournament that had a winner. */
  champion: TournamentPlay | null;
}

/** The podium of a day, or null when nobody won a game (draws and games against the computer only). */
export function podiumOf(stats: DayStats): Podium | null {
  if (stats.winners.length === 0) return null;
  const places = stats.winners.map((w) => ({ ...w, rank: stats.winners.findIndex((o) => o.wins === w.wins) + 1 }));
  const champion = stats.finished.findLast((t) => t.winnerId !== null) ?? null;
  return { games: stats.games, players: stats.players, places, streak: stats.streak, champion };
}
