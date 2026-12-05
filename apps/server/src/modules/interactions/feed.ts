import type { I18n } from '@lingui/core';
import type { CommunityPlay, PlayClock } from './schema';

// The lines Rok's Discord posts use to tell what a community played. Pure, so the posts can be
// tested in every language.

export type GamePlay = Extract<CommunityPlay, { kind: 'game' }>;
export type TournamentPlay = Extract<CommunityPlay, { kind: 'tournament' }>;

/** A game being played right now. */
export interface LiveGame {
  mode: string;
  clock: PlayClock | null;
  userIds: string[];
}

/** How a player shows in a post: a bold name, or a mention. */
export type NameOf = (userId: string) => string;

/** Discord markdown would style names like "_x_"; show them as typed. */
export const plain = (text: string) => text.replace(/[\\*_~`|>[\]]/g, (c) => `\\${c}`);

/** "**Alice**", shown as typed. */
export const bold = (text: string) => `**${plain(text)}**`;

/** "Alice, Bob and Carol" in the post's language. */
export function listOf(i18n: I18n, items: readonly string[]): string {
  return new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(items);
}

/** "3+2": minutes, then seconds added per move (chess notation, the same in every language). */
export function clockText(clock: PlayClock): string {
  return `${clock.initialMs / 60_000}+${clock.incrementMs / 1000}`;
}

/** The clock a mode's settings carry, if any. */
export function clockOf(config: unknown): PlayClock | null {
  if (typeof config !== 'object' || config === null || !('timeControl' in config)) return null;
  const tc = config.timeControl;
  if (typeof tc !== 'object' || tc === null || !('initialMs' in tc) || !('incrementMs' in tc)) return null;
  return typeof tc.initialMs === 'number' && typeof tc.incrementMs === 'number'
    ? { initialMs: tc.initialMs, incrementMs: tc.incrementMs }
    : null;
}

function modeName(i18n: I18n, mode: string): string {
  switch (mode) {
    case 'standard':
      return i18n._('Classic');
    case 'bughouse':
      return i18n._('Bughouse');
    case 'chaos':
      return i18n._('Chaos Duel');
    case 'chaosffa':
      return i18n._('Chaos Free-for-all');
    case 'fourplayer':
      return i18n._('4 Player Chess');
    case 'handbrain':
      return i18n._('Hand and brain');
    case 'simul':
      return i18n._('Simul');
    default:
      return mode;
  }
}

/** "Classic 3+2", or just the mode when it has no clock. */
export function gameName(i18n: I18n, mode: string, clock: PlayClock | null): string {
  const name = modeName(i18n, mode);
  return clock ? `${name} ${clockText(clock)}` : name;
}

/**
 * How a game ended, worded like the app's result screen: "by checkmate", "on time". Null for reasons
 * with no words here (a mode's own reasons, older plays that kept none).
 */
export function reasonText(i18n: I18n, reason: string | undefined): string | null {
  switch (reason) {
    case 'checkmate':
      return i18n._('by checkmate');
    case 'timeout':
      return i18n._('on time');
    case 'resign':
    case 'resigned':
      return i18n._('by resignation');
    case 'abandoned':
    case 'forfeit':
      return i18n._('by abandonment');
    case 'agreement':
      return i18n._('by agreement');
    case 'stalemate':
      return i18n._('by stalemate');
    case 'insufficient':
      return i18n._('by insufficient material');
    case 'threefold':
      return i18n._('by repetition');
    case 'fifty-move':
      return i18n._('by the 50-move rule');
    default:
      return null;
  }
}

/** Discord's relative timestamp ("5 minutes ago"): each reader sees it in their own language, kept current by Discord. */
export function relativeTime(at: number): string {
  return `<t:${Math.floor(at / 1000)}:R>`;
}

/** "♟️ **Alice** beat **Bob** · by checkmate · Classic 3+2", "🤝 **Alice** and **Bob** drew · Bughouse 3+0". */
export function gameLine(i18n: I18n, play: GamePlay, name: NameOf): string {
  const names = (ids: readonly string[]) => listOf(i18n, ids.map(name));
  let text: string;
  if (play.result === 'draw') text = i18n._('{players} drew', { players: names([...play.winners, ...play.others]) });
  else if (play.winners.length > 0 && play.others.length > 0)
    text = i18n._('{winners} beat {losers}', { winners: names(play.winners), losers: names(play.others) });
  else if (play.winners.length > 0) text = i18n._('{winners} won', { winners: names(play.winners) });
  else text = i18n._('{losers} lost', { losers: names(play.others) });
  const how = reasonText(i18n, play.reason);
  return `${play.result === 'draw' ? '🤝' : '♟️'} ${text}${how ? ` · ${how}` : ''} · ${gameName(i18n, play.mode, play.clock)}`;
}

/** "🏁 The arena **Friday** started", "🏆 **Alice** won the round robin **Club night**". */
export function tournamentLine(i18n: I18n, play: TournamentPlay, name: NameOf): string {
  const values = { name: bold(play.name), winner: play.winnerId ? name(play.winnerId) : '' };
  const arena = play.format === 'arena';
  if (play.event === 'started')
    return `🏁 ${arena ? i18n._('The arena {name} started', values) : i18n._('The round robin {name} started', values)}`;
  if (play.winnerId)
    return `🏆 ${arena ? i18n._('{winner} won the arena {name}', values) : i18n._('{winner} won the round robin {name}', values)}`;
  return `🏁 ${arena ? i18n._('The arena {name} is over', values) : i18n._('The round robin {name} is over', values)}`;
}

export function playLine(i18n: I18n, play: CommunityPlay, name: NameOf): string {
  return play.kind === 'game' ? gameLine(i18n, play, name) : tournamentLine(i18n, play, name);
}

/** "🎮 **Alice** and **Bob** are playing · Classic 3+2". */
export function liveLine(i18n: I18n, game: LiveGame, name: NameOf): string {
  const players = listOf(i18n, game.userIds.map(name));
  const text = i18n._('{count, plural, one {{players} is playing} other {{players} are playing}}', { count: game.userIds.length, players });
  return `🎮 ${text} · ${gameName(i18n, game.mode, game.clock)}`;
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

/** What the next-day summary's podium picture shows. */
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
