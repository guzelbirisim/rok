import type { ArenaResult, PairingResult } from '@chessdc/shared';

/** A pairing as the pure tournament rules see it. */
export interface Game {
  white: string;
  /** Null for a bye. */
  black: string | null;
  result: PairingResult | null;
}

/** The result `player` got from a finished game, or null if it doesn't count for them (aborted, bye, unfinished). */
export function resultFor(game: Game, player: string): ArenaResult | null {
  if (game.black === null || (game.white !== player && game.black !== player)) return null;
  switch (game.result) {
    case 'draw':
      return 'draw';
    case 'doubleForfeit':
      return 'loss';
    case 'white':
      return game.white === player ? 'win' : 'loss';
    case 'black':
      return game.black === player ? 'win' : 'loss';
    default:
      return null;
  }
}

/** The other player of a game, or null for a bye. */
export function opponentOf(game: Game, player: string): string | null {
  return game.white === player ? game.black : game.white;
}
