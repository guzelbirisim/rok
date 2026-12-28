import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import type { Side } from '@rok/rules';
import { fullMoves, type GameOrigin, type GameSeat, type GameSummary, moveStars, type PlayerInfo, type QuestStars } from '@rok/shared';
import type { IllustrationName } from '@/assets/illustrations';
import { levelName } from '@/lib/engine/levels';
import type { Tint } from '@/ui/kit/tints';
import { storedChaosLabel } from '../chaos/labels';
import { timeControlLabel } from '../replay/gameText';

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

/**
 * A Daily quest game's stars: the ones the server stored (null while it still checks the moves); games
 * saved before stars were stored get them from the move count.
 */
export function questRowStars(game: Pick<GameSummary, 'moveCount' | 'meta'>, outcome: Outcome): QuestStars | null {
  if (game.meta?.quest) return game.meta.quest.stars;
  return outcome === 'win' ? moveStars(fullMoves(game.moveCount)) : 0;
}

/** Who `userId` played against; for games they didn't play in, both sides matter, so null. */
export function opponentOf(game: Sides, userId: string): PlayerInfo | null {
  const side = sideOf(game, userId);
  if (!side) return null;
  return side === 'white' ? game.black : game.white;
}

export interface OriginMeta {
  label: MessageDescriptor;
  illustration: IllustrationName;
  tint: Tint;
}

export const ORIGINS: Record<GameOrigin, OriginMeta> = {
  live: { label: msg`Friends`, illustration: 'crossedSwords', tint: 'play' },
  computer: { label: msg`Bots`, illustration: 'robot', tint: 'computer' },
  daily: { label: msg`Quests`, illustration: 'calendar', tint: 'daily' },
  import: { label: msg`Imported`, illustration: 'books', tint: 'games' },
};

export type GamesFilter = 'all' | GameOrigin;

export interface GameFilterMeta {
  id: GamesFilter;
  label: MessageDescriptor;
  /** One line telling a newcomer what this filter shows. */
  caption: MessageDescriptor;
}

const FILTER_CAPTIONS: Record<GamesFilter, MessageDescriptor> = {
  all: msg`Every game you played, saved or imported`,
  live: msg`Games against people, here on Rok`,
  computer: msg`Games against the bots`,
  daily: msg`Your Daily quest tries`,
  import: msg`Games you brought in from chess.com`,
};

export const GAME_FILTERS: readonly GameFilterMeta[] = [
  { id: 'all', label: msg`All`, caption: FILTER_CAPTIONS.all },
  ...(['daily', 'live', 'computer', 'import'] as const).map((id) => ({ id, label: ORIGINS[id].label, caption: FILTER_CAPTIONS[id] })),
];

const MODE_LABELS: Record<string, MessageDescriptor> = {
  handbrain: msg`Hand and brain`,
  vote: msg`Vote chess`,
  bughouse: msg`Bughouse`,
  fourplayer: msg`4 Player Chess`,
  simul: msg`Simul`,
};

type RowGame = Pick<GameSummary, 'origin' | 'mode' | 'timeControl' | 'white' | 'black' | 'result' | 'termination' | 'moveCount'> &
  Partial<Pick<GameSummary, 'meta'>>;

/** The colored chip on a history row: "Quest", "Bot · Casual", "Bughouse", "Chaos · Atomic + Fog", "Classic 3+2". */
export function rowChip(i18n: I18n, g: Pick<GameSummary, 'origin' | 'mode' | 'timeControl' | 'white' | 'black' | 'meta'>): string {
  if (g.meta?.chaos) return storedChaosLabel(i18n, g.meta.chaos);
  if (g.origin === 'daily') return g.meta?.quest?.practice ? i18n._(msg`Quest practice`) : i18n._(msg`Quest`);
  if (g.origin === 'import') return i18n._(msg`Imported`);
  const bot = g.white.kind === 'ai' ? g.white : g.black.kind === 'ai' ? g.black : null;
  if (g.origin === 'computer' && bot) {
    const name = i18n._(levelName(bot.level));
    return i18n._(msg`Bot · ${name}`);
  }
  const mode = MODE_LABELS[g.mode];
  if (mode) return i18n._(mode);
  if (!g.timeControl) return i18n._(msg`Classic`);
  const time = timeControlLabel(i18n, g.timeControl);
  return i18n._(msg`Classic ${time}`);
}

// Vote chess is gone, but its stored games still show in history.
const MODE_TINTS: Record<string, Tint> = {
  bughouse: 'bughouse',
  vote: 'pink',
  handbrain: 'handbrain',
  fourplayer: 'fourplayer',
  simul: 'mint',
};

/** The chip's color: lime quests, mode colors for friend games (mint for Chaos), blue bots. */
export function rowTint(g: Pick<GameSummary, 'origin' | 'mode' | 'meta'>): Tint {
  if (g.meta?.chaos) return 'mint';
  if (g.origin === 'live') return MODE_TINTS[g.mode] ?? 'play';
  return g.origin === 'daily' ? 'green' : ORIGINS[g.origin].tint;
}

function playerName(i18n: I18n, p: PlayerInfo): string {
  switch (p.kind) {
    case 'user':
      return p.user.name;
    case 'ai': {
      const name = i18n._(levelName(p.level));
      return i18n._(msg`${name} bot`);
    }
    case 'team':
      return p.members.length > 0 ? p.members.map((m) => m.name).join(' + ') : p.name;
    case 'external':
      return p.name;
  }
}

/** "vs mira", "vs Casual bot", "with kai vs mira + lou"; both sides for games you only saved. */
export function rowTitle(i18n: I18n, g: RowGame, userId: string): string {
  const team = seatTeam(g, userId);
  const seats = g.meta?.seats;
  let partners: string[];
  let opponent: string;
  if (seats && team) {
    // Games with more than two players: everyone on your team, and everyone else.
    const names = (keep: (s: GameSeat) => boolean) => [...new Set(seats.filter(keep).map((s) => playerName(i18n, s.player)))];
    partners = names((s) => s.team === team && !isOnSide(s.player, userId));
    opponent = names((s) => s.team !== team).join(', ');
  } else {
    const side = sideOf(g, userId);
    if (!side) {
      const white = playerName(i18n, g.white);
      const black = playerName(i18n, g.black);
      return i18n._(msg`${white} vs ${black}`);
    }
    const mine = g[side];
    opponent = playerName(i18n, side === 'white' ? g.black : g.white);
    partners = mine.kind === 'team' ? mine.members.filter((m) => m.id !== userId).map((m) => m.name) : [];
  }
  if (partners.length === 0) return i18n._(msg`vs ${opponent}`);
  const mates = partners.join(' + ');
  return i18n._(msg`with ${mates} vs ${opponent}`);
}

const SCORES: Record<NonNullable<GameSummary['result']>, string> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '½-½' };

/** "Won · 23 moves" (bots and quests count moves), "Lost on time", "Draw"; the plain score for games you didn't play. */
export function rowResult(i18n: I18n, g: RowGame, userId: string): string {
  const outcome = outcomeFor(g, userId);
  if (outcome === 'win') {
    if (g.origin === 'live') return i18n._(msg`Won`);
    return i18n._(msg`${plural(fullMoves(g.moveCount), { one: 'Won · # move', other: 'Won · # moves' })}`);
  }
  if (outcome === 'draw') return i18n._(msg({ message: 'Draw', context: 'game result' }));
  if (outcome === 'loss') {
    if (g.termination === 'timeout') return i18n._(msg`Lost on time`);
    if (g.termination === 'resign') return i18n._(msg`Resigned`);
    if (g.termination === 'move-limit') return i18n._(msg`Out of moves`);
    return i18n._(msg`Lost`);
  }
  return g.result ? SCORES[g.result] : i18n._(msg`No result`);
}

const DAY_MS = 24 * 60 * 60_000;

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "Today", "Yesterday", "3 days ago", "Mar 4", "Mar 4, 2024" (local time, in the page language). */
export function formatGameDate(i18n: I18n, ms: number, now: number): string {
  const days = Math.round((startOfDay(now) - startOfDay(ms)) / DAY_MS);
  if (days <= 0) return i18n._(msg`Today`);
  if (days === 1) return i18n._(msg`Yesterday`);
  if (days < 7) return i18n._(msg`${days} days ago`);
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  return i18n.date(new Date(ms), { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}
