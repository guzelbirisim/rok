import { beforeEach, describe, expect, it } from 'vitest';
import { addPremove, clearPremoves, MAX_PREMOVES, type PremoveDecision, stepPremoves } from './premoves';

const ID = 'game';
/** Plays White's premoves: even plies are White's turn. Every move is legal except the ones in `illegal`. */
function board(illegal: string[] = []) {
  const played: string[] = [];
  const step = (ply: number) =>
    stepPremoves<string, string>(
      ID,
      ply,
      (move): PremoveDecision<string> =>
        ply % 2 === 1 ? { kind: 'wait' } : illegal.includes(move) ? { kind: 'drop' } : { kind: 'play', move },
      (move) => {
        played.push(move);
        return true;
      },
    );
  return { played, step };
}

beforeEach(() => clearPremoves(ID));

describe('stacked premoves', () => {
  it('plays one per turn, in order', () => {
    const { played, step } = board();
    for (const move of ['a', 'b', 'c']) addPremove(ID, move, 1);
    step(1);
    expect(played).toEqual([]);
    step(2);
    expect(played).toEqual(['a']);
    step(3);
    step(4);
    step(5);
    step(6);
    step(8);
    expect(played).toEqual(['a', 'b', 'c']);
  });

  it('never plays the second one on the same turn while the first is on its way', () => {
    const { played, step } = board();
    addPremove(ID, 'a', 1);
    addPremove(ID, 'b', 1);
    step(2);
    step(2);
    step(2);
    expect(played).toEqual(['a']);
    step(4);
    expect(played).toEqual(['a', 'b']);
  });

  it('drops the rest with one that is no longer legal', () => {
    const { played, step } = board(['b']);
    for (const move of ['a', 'b', 'c']) addPremove(ID, move, 1);
    expect(step(2)).toBeNull();
    step(3);
    expect(step(4)).toBe('b');
    step(6);
    step(8);
    expect(played).toEqual(['a']);
  });

  it('drops the rest when the board rejects one outright', () => {
    addPremove(ID, 'a', 1);
    addPremove(ID, 'b', 1);
    expect(
      stepPremoves<string, string>(
        ID,
        2,
        (move) => ({ kind: 'play', move }),
        () => false,
      ),
    ).toBe('a');
    const { played, step } = board();
    step(4);
    expect(played).toEqual([]);
  });

  it('forgets them when a move is refused by the server or taken back', () => {
    const { played, step } = board();
    addPremove(ID, 'a', 1);
    addPremove(ID, 'b', 1);
    step(2);
    step(3);
    // The server refused the first one: the board is back where it was, and it's the player's turn again.
    step(2);
    step(4);
    expect(played).toEqual(['a']);
  });

  it('waits for the reply to a move the server has not confirmed yet', () => {
    const { played, step } = board();
    // A simul host just moved (ply 3 shown), but their boards still say ply 2, White to move.
    addPremove(ID, 'a', 2, 3);
    step(2);
    step(3);
    expect(played).toEqual([]);
    step(4);
    expect(played).toEqual(['a']);
  });

  it('takes five at most', () => {
    for (let i = 0; i < MAX_PREMOVES; i++) expect(addPremove(ID, `${i}`, 1)).toBe(true);
    expect(addPremove(ID, 'one too many', 1)).toBe(false);
  });
});
