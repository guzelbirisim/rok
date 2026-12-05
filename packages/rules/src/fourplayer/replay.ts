import type { Army } from './board';
import { claim, type FourGame, findMove, newGame, play, resign, type Variant } from './game';

/** What a player (or the server for them) did: a move, leaving the game, or claiming the win. */
export type FourAction =
  | { type: 'move'; uci: string }
  | { type: 'resign'; reason: 'resigned' | 'timeout' | 'abandoned' }
  | { type: 'claim' };

/**
 * One step of a game's timeline. Walking kings move at random right after a step, so the step keeps the
 * random numbers it drew (`rolls`): replaying them gives back the very same game, points and eliminations included.
 */
export interface FourStep {
  army: Army;
  action: FourAction;
  rolls: number[];
}

/** Plays `action` for `army`. Throws when a move isn't legal now. */
export function applyAction(game: FourGame, army: Army, action: FourAction, random: () => number): FourGame {
  switch (action.type) {
    case 'move': {
      const move = game.turn === army ? findMove(game, action.uci) : null;
      if (!move) throw new Error(`${army} can't play ${action.uci}`);
      return play(game, move, random);
    }
    case 'resign':
      return resign(game, army, action.reason, random);
    case 'claim':
      return claim(game, army, random);
  }
}

/** A `random` that remembers every number it hands out, for the step's `rolls`. */
export function recordingRandom(random: () => number): { random: () => number; rolls: number[] } {
  const rolls: number[] = [];
  return {
    rolls,
    random: () => {
      const roll = random();
      rolls.push(roll);
      return roll;
    },
  };
}

/** Every position of a recorded game: the start, then the game after each step. */
export function replayGame(variant: Variant, empty: readonly Army[], steps: readonly FourStep[]): FourGame[] {
  const games = [newGame(variant, empty)];
  for (const step of steps) {
    let next = 0;
    const random = () => step.rolls[next++] ?? 0;
    games.push(applyAction(games.at(-1)!, step.army, step.action, random));
  }
  return games;
}
