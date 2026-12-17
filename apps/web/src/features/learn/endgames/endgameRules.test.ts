import { HOLD_MOVES } from '@rok/shared';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { judgeBotMove, judgeVerdict } from './endgameRules';

describe('practicing the opposite side of an endgame', () => {
  it('lets Black play a lost position and White play a drawn one without relaxing graded attempts', () => {
    expect(judgeVerdict('hold', 'win', false, true)).toBeNull();
    expect(judgeVerdict('promote', 'draw', false, true)).toBeNull();
    expect(judgeVerdict('hold', 'win', false, false)?.won).toBe(false);
    expect(judgeVerdict('promote', 'draw', false, false)?.won).toBe(false);
  });

  it('still checks whether the new piece is safe in practice', () => {
    expect(judgeVerdict('promote', 'draw', true, true)?.won).toBe(false);
    expect(judgeVerdict('promote', 'loss', true, true)?.won).toBe(true);
  });

  it('does not count promotion as stopping the pawn, even on the last move', () => {
    const board = new Chess('8/4P3/7k/8/8/8/8/1K6 w - - 0 1');
    const move = board.move('e8=Q');
    expect(judgeBotMove('hold', board, HOLD_MOVES, move, true)?.won).toBe(false);
  });

  it('lets Black finish the defense even when perfect play would lose eventually', () => {
    const board = new Chess('8/8/4K3/8/4P3/8/8/1k6 w - - 0 1');
    const move = board.move('e5');
    expect(judgeBotMove('hold', board, HOLD_MOVES - 1, move, true)).toBeNull();
    expect(judgeBotMove('hold', board, HOLD_MOVES, move, true)?.won).toBe(true);
  });

  it('ends the promotion exercise when the defending rook takes the pawn', () => {
    const board = new Chess('7k/8/8/8/8/r3P3/1R6/1K6 b - - 0 1');
    const move = board.move('Rxe3');
    expect(judgeBotMove('promote', board, 1, move, true)?.won).toBe(false);
  });
});
