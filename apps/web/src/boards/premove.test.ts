import { describe, expect, it } from 'vitest';
import { decidePremove, plyOf, premoveAmong, premovedFen, premoveTargets } from './premove';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';

function destinations(fen: string, side: 'white' | 'black', from: string): string[] {
  return premoveTargets(fen, side)
    .filter((t) => t.from === from)
    .map((t) => t.to)
    .sort();
}

describe('premoveTargets', () => {
  it('works for the side that is not to move', () => {
    // White just played e4; it's Black's turn, White premoves.
    expect(destinations(AFTER_E4, 'white', 'g1')).toEqual(['e2', 'f3', 'h3']);
  });

  it('only offers the given side its own pieces', () => {
    const froms = new Set(premoveTargets(AFTER_E4, 'white').map((t) => t.from));
    expect(froms.has('e7')).toBe(false);
    expect(froms.has('e4')).toBe(true);
  });

  it('lets sliders pass through pieces that may move away', () => {
    // The c1 bishop is boxed in by its own pawns now, but premoves look past them.
    expect(destinations(START, 'white', 'c1')).toEqual(['a3', 'b2', 'd2', 'e3', 'f4', 'g5', 'h6']);
  });

  it('includes pawn pushes, the double step from the start row and both diagonals', () => {
    expect(destinations(AFTER_E4, 'white', 'd2')).toEqual(['c3', 'd3', 'd4', 'e3']);
    expect(destinations(AFTER_E4, 'white', 'e4')).toEqual(['d5', 'e5', 'f5']);
    expect(destinations(START, 'black', 'a7')).toEqual(['a5', 'a6', 'b6']);
  });

  it('offers castling only while the rights remain', () => {
    const castleReady = 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1';
    expect(destinations(castleReady, 'white', 'e1')).toContain('g1');
    expect(destinations(castleReady, 'white', 'e1')).toContain('c1');
    const noRights = 'r3k2r/8/8/8/8/8/8/R3K2R b kq - 0 1';
    expect(destinations(noRights, 'white', 'e1')).not.toContain('g1');
  });
});

describe('premovedFen', () => {
  const placement = (fen: string) => fen.split(' ')[0];

  it('stacks premoves: the next one starts where the last one ended', () => {
    const fen = premovedFen(AFTER_E4, 'white', [
      { from: 'g1', to: 'f3' },
      { from: 'f3', to: 'g5' },
    ]);
    expect(placement(fen)).toBe('rnbqkbnr/pppppppp/8/6N1/4P3/8/PPPP1PPP/RNBQKB1R');
    expect(destinations(fen, 'white', 'g5')).toEqual(['e4', 'e6', 'f3', 'f7', 'h3', 'h7']);
    expect(destinations(fen, 'white', 'g1')).toEqual([]);
  });

  it('castles with the rook and gives up castling after the king moved', () => {
    const fen = premovedFen('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'white', [{ from: 'e1', to: 'g1' }]);
    expect(placement(fen)).toBe('r3k2r/8/8/8/8/8/8/R4RK1');
    const back = premovedFen('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'white', [
      { from: 'e1', to: 'e2' },
      { from: 'e2', to: 'e1' },
    ]);
    expect(destinations(back, 'white', 'e1')).not.toContain('g1');
  });

  it('shows a queen for a pawn on the last row, drops, and lands on kings and own pieces', () => {
    expect(placement(premovedFen('k7/7P/8/8/8/8/8/K7 b - - 0 1', 'white', [{ from: 'h7', to: 'h8' }]))).toBe('k6Q/8/8/8/8/8/8/K7');
    expect(placement(premovedFen('k7/8/8/8/8/8/8/K7 b - - 0 1', 'white', [{ from: 'c3', to: 'c3', drop: 'n' }]))).toBe(
      'k7/8/8/8/8/2N5/8/K7',
    );
    const taken = premovedFen('k7/8/8/8/8/8/8/KR6 b - - 0 1', 'white', [
      { from: 'b1', to: 'b8' },
      { from: 'b8', to: 'a8' },
    ]);
    expect(placement(taken)).toBe('R7/8/8/8/8/8/8/K7');
    expect(destinations(taken, 'white', 'a8')).toContain('h8');
  });

  it("skips a premove whose piece was taken instead of moving the opponent's", () => {
    const fen = 'k7/8/8/8/8/8/1q6/K7 w - - 0 1';
    expect(placement(premovedFen(fen, 'white', [{ from: 'b2', to: 'b3' }]))).toBe('k7/8/8/8/8/8/1q6/K7');
  });
});

describe('plyOf', () => {
  it('counts up by one with every move', () => {
    expect(plyOf(AFTER_E4) - plyOf(START)).toBe(1);
    expect(plyOf('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2') - plyOf(AFTER_E4)).toBe(1);
  });
});

describe('premoveAmong', () => {
  it('finds the legal move, a promotion as a queen unless another piece was picked', () => {
    expect(premoveAmong(['g1f3'], { from: 'g1', to: 'f3' })).toEqual({ from: 'g1', to: 'f3' });
    expect(premoveAmong(['a7a8q', 'a7a8n'], { from: 'a7', to: 'a8' })).toEqual({ from: 'a7', to: 'a8', promotion: 'q' });
    expect(premoveAmong(['a7a8q', 'a7a8n'], { from: 'a7', to: 'a8', promotion: 'n' })).toEqual({ from: 'a7', to: 'a8', promotion: 'n' });
    expect(premoveAmong(['e2e4'], { from: 'g1', to: 'f3' })).toBeNull();
  });
});

describe('decidePremove', () => {
  it('waits while it is still the opponent’s turn', () => {
    expect(decidePremove(AFTER_E4, 'white', { from: 'g1', to: 'f3' })).toEqual({ kind: 'wait' });
  });

  it('plays the premove when it is legal after the reply', () => {
    const afterE5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
    expect(decidePremove(afterE5, 'white', { from: 'g1', to: 'f3' })).toEqual({ kind: 'play', move: { from: 'g1', to: 'f3' } });
  });

  it('drops a premove the reply made illegal', () => {
    // White premoved Ng1-f3, but the reply ...Bb4+ gives check and Nf3 doesn't answer it.
    const inCheck = 'rnbqk1nr/pppp1ppp/8/4p3/1b2P3/8/PPP2PPP/RNBQKBNR w KQkq - 1 3';
    expect(decidePremove(inCheck, 'white', { from: 'g1', to: 'f3' })).toEqual({ kind: 'drop' });
  });

  it('drops a premove whose target became blocked', () => {
    const blocked = 'rnbqkbnr/pppp1ppp/8/8/4p3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 2';
    // A premoved e2-e4 can't happen once a black pawn stands on e4.
    expect(decidePremove(blocked, 'white', { from: 'e2', to: 'e4' })).toEqual({ kind: 'drop' });
  });

  it('promotes to a queen unless another piece was picked', () => {
    const promo = '8/P7/8/8/8/8/8/k6K w - - 0 1';
    expect(decidePremove(promo, 'white', { from: 'a7', to: 'a8' })).toEqual({
      kind: 'play',
      move: { from: 'a7', to: 'a8', promotion: 'q' },
    });
    expect(decidePremove(promo, 'white', { from: 'a7', to: 'a8', promotion: 'n' })).toEqual({
      kind: 'play',
      move: { from: 'a7', to: 'a8', promotion: 'n' },
    });
  });

  it('captures when the reply left a piece to take', () => {
    const recapture = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    expect(decidePremove(recapture, 'white', { from: 'e4', to: 'd5' })).toEqual({ kind: 'play', move: { from: 'e4', to: 'd5' } });
  });
});
