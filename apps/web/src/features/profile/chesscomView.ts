import type { ChesscomGameSummary, ChesscomMonth, ChesscomTimeClass } from '@chessdc/shared';
import { CalendarDays, type LucideIcon, Rocket, Timer, Zap } from 'lucide-react';
import type { Outcome } from '@/features/games/gameView';
import type { Tint } from '@/ui/kit/tints';

/** Where chess.com members edit their Location field. */
export const CHESSCOM_SETTINGS_URL = 'https://www.chess.com/settings';

export const TIME_CLASSES: readonly { id: ChesscomTimeClass; label: string; icon: LucideIcon; tint: Tint }[] = [
  { id: 'rapid', label: 'Rapid', icon: Timer, tint: 'green' },
  { id: 'blitz', label: 'Blitz', icon: Zap, tint: 'yellow' },
  { id: 'bullet', label: 'Bullet', icon: Rocket, tint: 'orange' },
  { id: 'daily', label: 'Daily', icon: CalendarDays, tint: 'sky' },
];

export function timeClassMeta(id: ChesscomTimeClass) {
  return TIME_CLASSES.find((t) => t.id === id)!;
}

/** Whole-number win percentage, or null before any game. Draws count as half. */
export function winRate({ win, loss, draw }: { win: number; loss: number; draw: number }): number | null {
  const games = win + loss + draw;
  return games ? Math.round(((win + draw / 2) / games) * 100) : null;
}

/** "Nov 2025" */
export function monthLabel({ year, month }: ChesscomMonth): string {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** How a chess.com game went for `username` (case-insensitive). */
export function chesscomOutcome(game: Pick<ChesscomGameSummary, 'white' | 'black' | 'result'>, username: string): Outcome {
  const name = username.toLowerCase();
  const side = game.white.username.toLowerCase() === name ? 'white' : game.black.username.toLowerCase() === name ? 'black' : null;
  if (!side || !game.result) return 'none';
  if (game.result === '1/2-1/2') return 'draw';
  return (game.result === '1-0') === (side === 'white') ? 'win' : 'loss';
}

/** The other player in a chess.com game, from `username`'s point of view. */
export function chesscomOpponent(game: Pick<ChesscomGameSummary, 'white' | 'black'>, username: string) {
  return game.white.username.toLowerCase() === username.toLowerCase() ? game.black : game.white;
}
