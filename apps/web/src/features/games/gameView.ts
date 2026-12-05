import { aiLevel, type Side } from '@rok/rules';
import { fullMoves, type GameOrigin, type GameSeat, type GameSummary, type PlayerInfo, timeControlText } from '@rok/shared';
import type { IllustrationName } from '@/assets/illustrations';
import type { Tint } from '@/ui/kit/tints';

/** How a game went for one player. 'none' = no result, or they didn't play in it. */
export type Outcome = 'win' | 'loss' | 'draw' | 'none';

type Sides = Pick<GameSummary, 'white' | 'black'>;

function isOnSide(p: PlayerInfo, userId: string): boolean {
  if (p.kind === 'user') return p.user.id === userId;
  if (p.kind === 'team') return p.members.some((m) => m.id === userId);
  return false;
}

/** The side `userId` played, or null when they only saved or imported the game. */
export function sideOf(game: Sides, userId: string): Side | null {
  if (isOnSide(game.white, userId)) return 'white';
  if (isOnSide(game.black, userId)) return 'black';
  return null;
}

/** The team `userId` sat on in a game stored with seats (more than two players); null when they didn't, undefined without seats. */
function seatTeam(game: Partial<Pick<GameSummary, 'meta'>>, userId: string): string | null | undefined {
  const seats = game.meta?.seats;
  if (!seats) return undefined;
  return seats.find((s) => isOnSide(s.player, userId))?.team ?? null;
}

export function outcomeFor(game: Sides & Pick<GameSummary, 'result'> & Partial<Pick<GameSummary, 'meta'>>, userId: string): Outcome {
  const team = seatTeam(game, userId);
  const winners = game.meta?.winners;
  if (team !== undefined && winners) {
    if (team === null) return 'none';
    if (winners.length === 0) return 'draw';
    return winners.includes(team) ? 'win' : 'loss';
  }
  const side = sideOf(game, userId);
  if (!side || !game.result) return 'none';
  if (game.result === '1/2-1/2') return 'draw';
  return (game.result === '1-0') === (side === 'white') ? 'win' : 'loss';
}

/** Who `userId` played against; for games they didn't play in, both sides matter, so null. */
export function opponentOf(game: Sides, userId: string): PlayerInfo | null {
  const side = sideOf(game, userId);
  if (!side) return null;
  return side === 'white' ? game.black : game.white;
}

export interface OriginMeta {
  label: string;
  illustration: IllustrationName;
  tint: Tint;
}

export const ORIGINS: Record<GameOrigin, OriginMeta> = {
  live: { label: 'Friends', illustration: 'crossedSwords', tint: 'play' },
  computer: { label: 'Bots', illustration: 'robot', tint: 'computer' },
  daily: { label: 'Quests', illustration: 'calendar', tint: 'daily' },
  import: { label: 'Imported', illustration: 'books', tint: 'games' },
};

export type GamesFilter = 'all' | GameOrigin;

export interface GameFilterMeta {
  id: GamesFilter;
  label: string;
  /** One line telling a newcomer what this filter shows. */
  caption: string;
}

const FILTER_CAPTIONS: Record<GamesFilter, string> = {
  all: 'Every game you played, saved or imported',
  live: 'Games against people, here on Rok',
  computer: 'Games against the bots',
  daily: 'Your Daily quest tries',
  import: 'Games you brought in from chess.com',
};

export const GAME_FILTERS: readonly GameFilterMeta[] = [
  { id: 'all', label: 'All', caption: FILTER_CAPTIONS.all },
  ...(['daily', 'live', 'computer', 'import'] as const).map((id) => ({ id, label: ORIGINS[id].label, caption: FILTER_CAPTIONS[id] })),
];

const MODE_LABELS: Record<string, string> = {
  handbrain: 'Hand and brain',
  vote: 'Vote chess',
  bughouse: 'Bughouse',
  fourplayer: '4 Player Chess',
};

/** Label for non-standard modes; null for plain chess. */
export function modeLabel(mode: string): string | null {
  return MODE_LABELS[mode] ?? null;
}

type RowGame = Pick<GameSummary, 'origin' | 'mode' | 'timeControl' | 'white' | 'black' | 'result' | 'termination' | 'moveCount'> &
  Partial<Pick<GameSummary, 'meta'>>;

/** The colored chip on a history row: "Quest", "Bot · Casual", "Bughouse", "Chaos · Atomic + Fog", "Classic 3+2". */
export function rowChip(g: Pick<GameSummary, 'origin' | 'mode' | 'timeControl' | 'white' | 'black' | 'meta'>): string {
  if (g.meta?.chaos) return g.meta.chaos.label;
  if (g.origin === 'daily') return 'Quest';
  if (g.origin === 'import') return 'Imported';
  const bot = g.white.kind === 'ai' ? g.white : g.black.kind === 'ai' ? g.black : null;
  if (g.origin === 'computer' && bot) return `Bot · ${aiLevel(bot.level).name}`;
  const mode = modeLabel(g.mode);
  if (mode) return mode;
  return g.timeControl ? `Classic ${timeControlText(g.timeControl)}` : 'Classic';
}

// Vote chess is gone, but its stored games still show in history.
const MODE_TINTS: Record<string, Tint> = { bughouse: 'bughouse', vote: 'pink', handbrain: 'handbrain', fourplayer: 'fourplayer' };

/** The chip's color: lime quests, mode colors for friend games (mint for Chaos), blue bots. */
export function rowTint(g: Pick<GameSummary, 'origin' | 'mode' | 'meta'>): Tint {
  if (g.meta?.chaos) return 'mint';
  if (g.origin === 'live') return MODE_TINTS[g.mode] ?? 'play';
  return g.origin === 'daily' ? 'green' : ORIGINS[g.origin].tint;
}

function playerName(p: PlayerInfo): string {
  switch (p.kind) {
    case 'user':
      return p.user.name;
    case 'ai':
      return `${aiLevel(p.level).name} bot`;
    case 'team':
      return p.members.length > 0 ? p.members.map((m) => m.name).join(' + ') : p.name;
    case 'external':
      return p.name;
  }
}

/** "vs mira", "vs Casual bot", "with kai vs mira + lou"; both sides for games you only saved. */
export function rowTitle(g: RowGame, userId: string): string {
  const team = seatTeam(g, userId);
  const seats = g.meta?.seats;
  let partners: string[];
  let opponent: string;
  if (seats && team) {
    // Games with more than two players: everyone on your team, and everyone else.
    const names = (keep: (s: GameSeat) => boolean) => [...new Set(seats.filter(keep).map((s) => playerName(s.player)))];
    partners = names((s) => s.team === team && !isOnSide(s.player, userId));
    opponent = names((s) => s.team !== team).join(', ');
  } else {
    const side = sideOf(g, userId);
    if (!side) return `${playerName(g.white)} vs ${playerName(g.black)}`;
    const mine = g[side];
    opponent = playerName(side === 'white' ? g.black : g.white);
    partners = mine.kind === 'team' ? mine.members.filter((m) => m.id !== userId).map((m) => m.name) : [];
  }
  return `${partners.length > 0 ? `with ${partners.join(' + ')} ` : ''}vs ${opponent}`;
}

const SCORES: Record<NonNullable<GameSummary['result']>, string> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '½-½' };

/** "Won · 23 moves" (bots and quests count moves), "Lost on time", "Draw"; the plain score for games you didn't play. */
export function rowResult(g: RowGame, userId: string): string {
  const outcome = outcomeFor(g, userId);
  if (outcome === 'win') return g.origin === 'live' ? 'Won' : `Won · ${fullMoves(g.moveCount)} moves`;
  if (outcome === 'draw') return 'Draw';
  if (outcome === 'loss') {
    if (g.termination === 'timeout') return 'Lost on time';
    if (g.termination === 'resign') return 'Resigned';
    if (g.termination === 'move-limit') return 'Out of moves';
    return 'Lost';
  }
  return g.result ? SCORES[g.result] : 'No result';
}

const DAY_MS = 24 * 60 * 60_000;

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "Today", "Yesterday", "3 days ago", "Mar 4", "Mar 4, 2024" (local time). */
export function formatGameDate(ms: number, now: number): string {
  const days = Math.round((startOfDay(now) - startOfDay(ms)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}
