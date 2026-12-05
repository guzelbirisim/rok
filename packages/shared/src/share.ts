import { z } from 'zod';
import type { GameRecord, PlayerInfo, Termination, TimeControl } from './games';

export function playerName(p: PlayerInfo): string {
  switch (p.kind) {
    case 'user':
      return p.user.name;
    case 'ai':
      return `Computer (level ${p.level})`;
    case 'team':
      return p.name;
    case 'external':
      return p.name;
  }
}

const WIN_HOW: Partial<Record<Termination, string>> = {
  checkmate: ' by checkmate',
  resign: ' by resignation',
  timeout: ' on time',
  abandoned: ' by abandonment',
};

const DRAW_HOW: Partial<Record<Termination, string>> = {
  agreement: ' by agreement',
  stalemate: ' by stalemate',
  insufficient: ' by insufficient material',
  threefold: ' by repetition',
  'fifty-move': ' by the 50-move rule',
  timeout: ' on time',
};

type ResultFields = Pick<GameRecord, 'white' | 'black' | 'result' | 'termination'>;

/** "alice won by checkmate", "Draw by stalemate", "Aborted". */
export function resultText(game: ResultFields): string {
  switch (game.result) {
    case '1-0':
      return `${playerName(game.white)} won${WIN_HOW[game.termination] ?? ''}`;
    case '0-1':
      return `${playerName(game.black)} won${WIN_HOW[game.termination] ?? ''}`;
    case '1/2-1/2':
      return `Draw${DRAW_HOW[game.termination] ?? ''}`;
    case null:
      return 'Aborted';
  }
}

/** "alice vs bob" */
export function gameTitle(game: Pick<GameRecord, 'white' | 'black'>): string {
  return `${playerName(game.white)} vs ${playerName(game.black)}`;
}

/** Full moves for a number of half-moves (plies): 7 plies = 4 moves. */
export function fullMoves(plies: number): number {
  return Math.ceil(plies / 2);
}

/** "4 moves", "1 move" */
export function movesText(plies: number): string {
  const moves = fullMoves(plies);
  return `${moves} ${moves === 1 ? 'move' : 'moves'}`;
}

/** "5+3", "10 min", "30s", "Untimed". */
export function timeControlText(tc: TimeControl | null): string {
  if (!tc) return 'Untimed';
  const minutes = tc.initialMs / 60_000;
  if (tc.incrementMs) return `${minutes >= 1 ? minutes : `${tc.initialMs / 1000}s`}+${tc.incrementMs / 1000}`;
  return minutes >= 1 ? `${minutes} min` : `${tc.initialMs / 1000}s`;
}

/** Website path of a game replay. */
export function gamePath(id: string): string {
  return `/games/${encodeURIComponent(id)}`;
}

/** Board PNG of a game's final position; `flip` shows it from Black's side. */
export function gameImagePath(id: string, flip = false): string {
  return `/api/games/${encodeURIComponent(id)}/image.png${flip ? '?flip=1' : ''}`;
}

/** A game's board picture for Discord's share dialog, uploaded with the player's own Discord access token. */
export const shareGameMomentInputSchema = z.object({
  gameId: z.string().min(1).max(32),
  accessToken: z.string().min(1).max(512),
});
export type ShareGameMomentInput = z.infer<typeof shareGameMomentInputSchema>;
