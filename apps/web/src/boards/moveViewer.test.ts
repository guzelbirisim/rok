import { START_FEN } from '@rok/rules';
import { describe, expect, it } from 'vitest';
import { keepSelection, positionAt } from './moveViewer';

describe('keepSelection', () => {
  it('keeps the start or an earlier move in Classic, but the newest move means live', () => {
    expect(keepSelection(null, 5, false)).toBeNull();
    expect(keepSelection({ index: 4, count: 5 }, 5, false)).toBeNull();
    expect(keepSelection({ index: -1, count: 5 }, 5, false)?.index).toBe(-1);
    expect(keepSelection({ index: 2, count: 5 }, 6, false)?.index).toBe(2);
  });

  it('returns to live when the bot or Simul opponent replies', () => {
    expect(keepSelection({ index: 2, count: 5 }, 6, true)).toBeNull();
  });

  it.each([true, false])('stays live when a different line reaches the old move count (snapBack: %s)', (snapBack) => {
    const picked = { index: snapBack ? 0 : 2, count: 4 };
    const afterUndo = keepSelection(picked, 2, snapBack);
    expect(afterUndo).toBeNull();
    expect(keepSelection(afterUndo, 4, snapBack)).toBeNull();
  });
});

describe('positionAt', () => {
  const moves = ['e2e4', 'e7e5', 'g1f3'].map((uci) => ({ uci }));

  it('is the start position before any move', () => {
    expect(positionAt(START_FEN, moves, -1)).toEqual({ fen: START_FEN, lastMove: null });
  });

  it('replays up to and including the picked move', () => {
    const after = positionAt(START_FEN, moves, 1);
    expect(after.fen).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    expect(after.lastMove).toEqual({ from: 'e7', to: 'e5' });
  });
});
