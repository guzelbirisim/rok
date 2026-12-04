import { BOARD_8, decodeBoard, fromFen, parseSquare, viewFor } from '@rok/rules/chaos';
import { describe, expect, it } from 'vitest';
import { applyLocally, type Selection, type TapResult, tap, targetsFor } from './moveInput';

const sq = (name: string) => parseSquare(BOARD_8, name)!;
const movesOf = (fen: string) => viewFor(fromFen(fen), 'white').moves;
const select = (from: string): Selection => ({ from: sq(from), path: [] });
const played = (result: TapResult) => (result.kind === 'play' ? result.move.id : result.kind);

describe('tap', () => {
  it('picks up a piece, shows its squares and plays a move', () => {
    const moves = movesOf('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    expect(tap(moves, null, sq('e2'))).toEqual({ kind: 'select', selection: select('e2') });
    expect(
      targetsFor(moves, select('e2'))
        .map((t) => t.square)
        .sort(),
    ).toEqual([sq('e3'), sq('e4')].sort());
    expect(played(tap(moves, select('e2'), sq('e4')))).toBe('e2e4');
    expect(tap(moves, select('e2'), sq('e2'))).toEqual({ kind: 'clear' });
    expect(tap(moves, select('e2'), sq('a5'))).toEqual({ kind: 'clear' });
  });

  it('walks a draughts chain one jump at a time and can stop after any jump', () => {
    const moves = movesOf('4k3/8/3p4/8/3p4/2M5/8/4K3 w - - 0 1');
    const first = tap(moves, select('c3'), sq('e5'));
    expect(first).toEqual({ kind: 'continue', selection: { from: sq('c3'), path: [sq('e5')] } });
    if (first.kind !== 'continue') throw new Error('expected the chain to go on');
    const chain = first.selection;
    expect(targetsFor(moves, chain)).toEqual(
      expect.arrayContaining([
        { square: sq('c7'), capture: true },
        { square: sq('e5'), capture: false, stop: true },
      ]),
    );
    expect(played(tap(moves, chain, sq('c7')))).toBe('c3e5c7');
    expect(played(tap(moves, chain, sq('e5')))).toBe('c3e5');
  });

  it('offers the promotion pieces in picker order', () => {
    const result = tap(movesOf('4k3/P7/8/8/8/8/8/4K3 w - - 0 1'), select('a7'), sq('a8'));
    expect(result.kind).toBe('promote');
    expect(result.kind === 'promote' && result.choices.map((m) => m.promotion)).toEqual(['q', 'r', 'b', 'n']);
  });

  it('castles by tapping the rook or the king landing square', () => {
    const moves = movesOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(played(tap(moves, select('e1'), sq('h1')))).toBe('e1h1');
    expect(played(tap(moves, select('e1'), sq('g1')))).toBe('e1h1');
    expect(played(tap(moves, select('e1'), sq('a1')))).toBe('e1a1');
    expect(targetsFor(moves, select('e1')).find((t) => t.square === sq('h1'))?.capture).toBe(false);
  });
});

describe('applyLocally', () => {
  it('moves the king and rook for castling and promotes', () => {
    const game = fromFen('4k3/P7/8/8/8/8/8/R3K2R w KQ - 0 1');
    const view = viewFor(game, 'white');
    const cells = decodeBoard(BOARD_8, view.board);
    const castle = view.moves.find((m) => m.id === 'e1h1')!;
    const after = applyLocally(cells, castle, 'white');
    expect(after[sq('g1')]).toEqual({ army: 'white', kind: 'k' });
    expect(after[sq('f1')]).toEqual({ army: 'white', kind: 'r' });
    expect(after[sq('e1')]).toBeNull();
    expect(after[sq('h1')]).toBeNull();
    const promote = view.moves.find((m) => m.id === 'a7a8n')!;
    expect(applyLocally(cells, promote, 'white')[sq('a8')]).toEqual({ army: 'white', kind: 'n', promoted: true });
  });
});
