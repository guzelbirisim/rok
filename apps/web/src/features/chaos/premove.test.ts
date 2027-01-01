import {
  type ChaosGame,
  createConfig,
  decodeBoard,
  findMove,
  fromFen,
  geometryOf,
  newGame,
  play,
  shapeOf,
  viewFor,
} from '@rok/rules/chaos';
import { describe, expect, it } from 'vitest';
import { matchPremove, pocketAfter, premoveCandidates, premovedCells } from './premove';

const duel = (variant: 'standard' | 'crazyhouse' = 'standard') =>
  createConfig({ variant, guests: false, fog: false, draft: false }, { format: 'duel', seed: 1 });

function candidatesFor(game: ChaosGame, army: 'white' | 'black') {
  const view = viewFor(game, army);
  const cells = decodeBoard(geometryOf(shapeOf(game.config)), view.board);
  return premoveCandidates(game.config, view, cells, army);
}

describe('premoveCandidates', () => {
  it("lets black queue moves through pieces that may move away, while it's white's turn", () => {
    const ids = candidatesFor(newGame(duel()), 'black').map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(['e7e5', 'g8f6', 'd8h4', 'f8b4', 'e7d6']));
    expect(ids.every((id) => !id.includes('@'))).toBe(true);
  });

  it('offers drops from the pocket and only the strongest promotion', () => {
    const game = fromFen('4k3/1P6/8/8/8/8/8/4K3[n] b - - 0 1', { variant: 'crazyhouse' });
    const white = candidatesFor(game, 'white').map((m) => m.id);
    expect(white).toContain('b7b8q');
    expect(white).not.toContain('b7b8n');
    const black = candidatesFor(game, 'black').map((m) => m.id);
    expect(black).toContain('N@d4');
  });
});

describe('stacked premoves', () => {
  it('picks the next premove from where the last one landed', () => {
    const game = newGame(duel());
    const view = viewFor(game, 'black');
    const cells = decodeBoard(geometryOf(shapeOf(game.config)), view.board);
    const knight = candidatesFor(game, 'black').find((m) => m.id === 'g8f6')!;
    const next = premoveCandidates(game.config, view, premovedCells(cells, [knight], 'black'), 'black').map((m) => m.id);
    expect(next).toContain('f6e4');
    expect(next).not.toContain('g8h6');
    // White's knight never moves for black.
    const theirs = candidatesFor(game, 'white').find((m) => m.id === 'g1f3')!;
    expect(premovedCells(cells, [theirs], 'black')).toBe(cells);
  });

  it('takes queued drops out of the pocket', () => {
    const game = fromFen('4k3/8/8/8/8/8/8/4K3[nnp] b - - 0 1', { variant: 'crazyhouse' });
    const drop = candidatesFor(game, 'black').find((m) => m.id === 'N@d4')!;
    expect(pocketAfter({ n: 2, p: 1 }, [drop])).toEqual({ n: 1, p: 1 });
  });
});

describe('matchPremove', () => {
  it('plays the queued move when it is legal, and drops it when it is not', () => {
    const config = duel();
    let game = newGame(config);
    const queued = candidatesFor(game, 'black').find((m) => m.id === 'd8h4')!;
    // The d7 pawn is still in the way after e4, so the queen can't go.
    game = play(game, findMove(game, 'e2e4')!);
    expect(matchPremove(queued, viewFor(game, 'black').moves)).toBeNull();
    const pawn = candidatesFor(newGame(config), 'black').find((m) => m.id === 'e7e5')!;
    expect(matchPremove(pawn, viewFor(game, 'black').moves)?.id).toBe('e7e5');
  });
});
