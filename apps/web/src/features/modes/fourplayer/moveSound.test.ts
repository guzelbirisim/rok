import { describe, expect, it } from 'vitest';
import { type FourSoundState, fourMoveSound } from './moveSound';

const at = (ply: number, pieces: number, checked: FourSoundState['checked'] = []): FourSoundState => ({ ply, pieces, checked });

describe('4 Player Chess move sounds', () => {
  it('leaves captures to the board, even a capture that gives check', () => {
    expect(fourMoveSound(at(4, 64), at(5, 63))).toBeNull();
    expect(fourMoveSound(at(4, 64), at(5, 63, ['blue']))).toBeNull();
  });

  it('plays a check only when the move puts an army in check', () => {
    expect(fourMoveSound(at(4, 64), at(5, 64, ['yellow']))).toBe('check');
    // Yellow was already in check before Blue's quiet move.
    expect(fourMoveSound(at(5, 64, ['yellow']), at(6, 64, ['yellow']))).toBe('move');
    expect(fourMoveSound(at(5, 64, ['yellow']), at(6, 64, ['yellow', 'green']))).toBe('check');
  });

  it('stays quiet when the game did not move on', () => {
    expect(fourMoveSound(at(5, 64), at(5, 64))).toBeNull();
  });
});
