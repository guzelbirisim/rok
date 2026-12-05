import { FOUR_ARMIES, type FourArmy, type FourPlayerView } from '@rok/shared';

/** What a 4 Player position needs to say how the next one should sound. */
export interface FourSoundState {
  ply: number;
  pieces: number;
  checked: readonly FourArmy[];
}

export function fourSoundState(game: Pick<FourPlayerView, 'ply' | 'pieces' | 'players'>): FourSoundState {
  return {
    ply: game.ply,
    pieces: game.pieces.length,
    checked: FOUR_ARMIES.filter((a) => game.players[a].inCheck && game.players[a].status !== 'out'),
  };
}

/**
 * The game's sound for a new position: a check when the move put another army in check, else a move. Captures get
 * nothing here because the board plays each capture's own sound, so a move never sounds twice. An army left in check
 * from an earlier move doesn't make every later move a check.
 */
export function fourMoveSound(before: FourSoundState, after: FourSoundState): 'move' | 'check' | null {
  if (after.ply <= before.ply || after.pieces < before.pieces) return null;
  return after.checked.some((a) => !before.checked.includes(a)) ? 'check' : 'move';
}
