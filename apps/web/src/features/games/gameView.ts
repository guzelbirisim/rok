import type { Side } from '@chessdc/rules';
import type { GameOrigin, GameSummary, PlayerInfo } from '@chessdc/shared';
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

export function outcomeFor(game: Sides & Pick<GameSummary, 'result'>, userId: string): Outcome {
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
  computer: { label: 'Computer', illustration: 'robot', tint: 'computer' },
  daily: { label: 'Daily', illustration: 'calendar', tint: 'daily' },
  import: { label: 'Imported', illustration: 'books', tint: 'games' },
};

export type GamesFilter = 'all' | GameOrigin;

export interface GameFilterMeta {
  id: GamesFilter;
  label: string;
  illustration: IllustrationName;
  /** One line telling a newcomer what this filter shows. */
  caption: string;
}

const FILTER_CAPTIONS: Record<GamesFilter, string> = {
  all: 'Every game you played, saved or imported',
  live: 'Games against people, here on chessdc',
  computer: 'Games against the computer',
  daily: 'Your Daily challenge tries',
  import: 'Games you brought in from chess.com',
};

export const GAME_FILTERS: readonly GameFilterMeta[] = [
  { id: 'all', label: 'All', illustration: 'sparkles', caption: FILTER_CAPTIONS.all },
  ...(['live', 'computer', 'daily', 'import'] as const).map((id) => ({
    id,
    label: ORIGINS[id].label,
    illustration: ORIGINS[id].illustration,
    caption: FILTER_CAPTIONS[id],
  })),
];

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
