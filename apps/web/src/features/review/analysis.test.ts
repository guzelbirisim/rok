import { describe, expect, it } from 'vitest';
import {
  betterMoveText,
  classify,
  formatEval,
  isSacrifice,
  moveAccuracy,
  type PositionEval,
  reviewMoves,
  summarize,
  toWhiteEval,
  winPercent,
} from './analysis';

const cp = (value: number): PositionEval['eval'] => ({ type: 'cp', value });

describe('winPercent', () => {
  it('is 50 at equality and symmetric', () => {
    expect(winPercent(cp(0))).toBe(50);
    expect(winPercent(cp(200)) + winPercent(cp(-200))).toBeCloseTo(100, 10);
  });

  it('matches the Lichess curve', () => {
    // 50 + 50 * (2 / (1 + e^(-0.368208)) - 1)
    expect(winPercent(cp(100))).toBeCloseTo(59.1, 1);
    expect(winPercent(cp(300))).toBeCloseTo(75.1, 1);
  });

  it('caps centipawns at 1000', () => {
    expect(winPercent(cp(5000))).toBe(winPercent(cp(1000)));
    expect(winPercent(cp(-5000))).toBe(winPercent(cp(-1000)));
  });

  it('maps mates to 0 and 100', () => {
    expect(winPercent({ type: 'mate', moves: 3, winner: 'white' })).toBe(100);
    expect(winPercent({ type: 'mate', moves: 0, winner: 'black' })).toBe(0);
  });
});

describe('toWhiteEval', () => {
  it('flips centipawns when Black is to move', () => {
    expect(toWhiteEval({ cp: 50 }, 'white')).toEqual(cp(50));
    expect(toWhiteEval({ cp: 50 }, 'black')).toEqual(cp(-50));
  });

  it('finds the mating side', () => {
    expect(toWhiteEval({ mate: 2 }, 'black')).toEqual({ type: 'mate', moves: 2, winner: 'black' });
    expect(toWhiteEval({ mate: -1 }, 'black')).toEqual({ type: 'mate', moves: 1, winner: 'white' });
    // "mate 0": the side to move is already mated.
    expect(toWhiteEval({ mate: 0 }, 'white')).toEqual({ type: 'mate', moves: 0, winner: 'black' });
  });
});

describe('moveAccuracy', () => {
  it('is about 100 for no loss and falls with bigger drops', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 2);
    expect(moveAccuracy(10)).toBeCloseTo(63.58, 2);
    expect(moveAccuracy(30)).toBeCloseTo(24.78, 2);
  });

  it('clamps to 0-100', () => {
    expect(moveAccuracy(100)).toBe(0);
    expect(moveAccuracy(-5)).toBeCloseTo(100, 2);
  });
});

describe('classify', () => {
  it('labels the engine move as best whatever the drop', () => {
    expect(classify('e2e4', 'e2e4', 40)).toBe('best');
  });

  it('uses the win% drop thresholds', () => {
    expect(classify('a2a3', 'e2e4', 1.99)).toBe('excellent');
    expect(classify('a2a3', 'e2e4', 2)).toBe('good');
    expect(classify('a2a3', 'e2e4', 9.99)).toBe('good');
    expect(classify('a2a3', 'e2e4', 10)).toBe('inaccuracy');
    expect(classify('a2a3', 'e2e4', 19.99)).toBe('inaccuracy');
    expect(classify('a2a3', 'e2e4', 20)).toBe('mistake');
    expect(classify('a2a3', 'e2e4', 30)).toBe('blunder');
  });
});

describe('isSacrifice', () => {
  it('spots a piece left where a cheaper piece can take it', () => {
    // Bxf7+ walks into the king: a bishop given for a pawn.
    expect(isSacrifice('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3', 'c4f7')).toBe(true);
  });

  it('ignores safe moves, even trades and pawn moves', () => {
    expect(isSacrifice('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3')).toBe(false);
    expect(isSacrifice('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4')).toBe(false);
    // Nxe5 takes a knight with a knight; the recapture is a fair trade.
    expect(isSacrifice('r1bqkb1r/pppp1ppp/5n2/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4', 'f3e5')).toBe(false);
  });
});

describe('reviewMoves and summarize', () => {
  it('measures drops from the mover side and skips unanalyzed moves', () => {
    const evals: (PositionEval | undefined)[] = [
      { eval: cp(20), best: 'e2e4' },
      { eval: cp(30), best: 'e7e5' },
      { eval: cp(400), best: 'd1h5' }, // Black threw away about 30%
      undefined,
    ];
    const reviews = reviewMoves(['e2e4', 'f7f6', 'g1f3'], 'white', evals);
    expect(reviews[0]).toMatchObject({ color: 'white', classification: 'best', drop: 0 });
    expect(reviews[1]).toMatchObject({ color: 'black', classification: 'mistake' });
    expect(reviews[1]!.drop).toBeCloseTo(winPercent(cp(400)) - winPercent(cp(30)), 10);
    expect(reviews[2]).toBeNull();

    const black = summarize(reviews, 'black');
    expect(black.counts).toMatchObject({ inaccuracy: 0, mistake: 1, blunder: 0 });
    expect(summarize(reviews, 'white').accuracy).toBeCloseTo(100, 2);
  });

  it('calls the best answer to a mistake great, and theory book', () => {
    const evals: PositionEval[] = [
      { eval: cp(20), best: 'e2e4' },
      { eval: cp(30), best: 'e7e5' },
      { eval: cp(400), best: 'd1h5' },
      { eval: cp(420), best: 'g7g6' },
    ];
    const reviews = reviewMoves(['e2e4', 'f7f6', 'd1h5'], 'white', evals, { inBook: (i) => i === 0 });
    expect(reviews.map((r) => r?.classification)).toEqual(['book', 'mistake', 'great']);
  });

  it('calls a sound sacrifice brilliant', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3';
    const evals: PositionEval[] = [
      { eval: cp(40), best: 'c4f7' },
      { eval: cp(60), best: 'e8f7' },
    ];
    expect(reviewMoves(['c4f7'], 'white', evals, { fens: [fen] })[0]?.classification).toBe('brilliant');
    // When the engine wanted castling and the sacrifice loses, it is just a blunder.
    const losing: PositionEval[] = [
      { eval: cp(40), best: 'e1g1' },
      { eval: cp(-500), best: 'e8f7' },
    ];
    expect(reviewMoves(['c4f7'], 'white', losing, { fens: [fen] })[0]?.classification).toBe('blunder');
  });

  it('starts with Black for games from a Black-to-move position', () => {
    const evals: PositionEval[] = [
      { eval: cp(0), best: 'e7e5' },
      { eval: cp(0), best: 'g1f3' },
    ];
    expect(reviewMoves(['e7e5'], 'black', evals)[0]?.color).toBe('black');
  });

  it('has no accuracy for a side without moves', () => {
    expect(summarize([], 'white').accuracy).toBeNull();
  });
});

describe('eval text', () => {
  it('formats pawns and mates', () => {
    expect(formatEval(cp(123))).toBe('+1.2');
    expect(formatEval(cp(-40))).toBe('-0.4');
    expect(formatEval(cp(3))).toBe('0.0');
    expect(formatEval({ type: 'mate', moves: 3, winner: 'black' })).toBe('-M3');
    expect(formatEval({ type: 'mate', moves: 0, winner: 'white' })).toBe('#');
  });

  it('explains the better move', () => {
    expect(betterMoveText('Nf3', cp(120))).toBe('Better was Nf3, about +1.2');
    expect(betterMoveText('Qh7+', { type: 'mate', moves: 2, winner: 'white' })).toBe('Better was Qh7+, White mates in 2');
  });
});
