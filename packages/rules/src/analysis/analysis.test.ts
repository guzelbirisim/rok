import { describe, expect, it } from 'vitest';
import {
  classify,
  formatEval,
  isSacrifice,
  moveAccuracy,
  type PositionEval,
  type ReviewContext,
  reviewMoves,
  summarize,
  toWhiteEval,
  winPercent,
} from '.';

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

  it("uses chess.com's expected points cutoffs", () => {
    const labels = [1.99, 2, 4.99, 5, 9.99, 10, 19.99, 20].map((drop) => classify('a2a3', 'e2e4', drop));
    expect(labels).toEqual(['excellent', 'good', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder']);
  });
});

describe('isSacrifice', () => {
  it('spots a piece left where a cheaper piece can take it', () => {
    // Bxf7+ walks into the king: a bishop given for a pawn.
    expect(isSacrifice('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3', 'c4f7')).toBe(true);
  });

  it('counts a piece given for two pawns', () => {
    // Morphy's Nxb5 in the Opera Game: cxb5 Bxb5+ leaves him two pawns for the knight.
    expect(isSacrifice('rn2kb1r/p3qppp/2p2n2/1p2p1B1/2B1P3/1QN5/PPP2PPP/R3K2R w KQkq - 0 10', 'c3b5')).toBe(true);
  });

  it('spots a queen left behind by the move', () => {
    // Legal's mate: Nxe5 lets the bishop on g4 take the queen.
    expect(isSacrifice('r2qkbnr/ppp2ppp/2np4/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5', 'f3e5')).toBe(true);
  });

  it('does not count a piece that was already lost, or a new queen', () => {
    expect(isSacrifice('4k3/8/8/3b4/8/8/P7/4K2R w - - 0 1', 'a2a3')).toBe(false);
    expect(isSacrifice('2r1k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b7b8q')).toBe(false);
  });

  it('ignores safe moves, even trades and pawn moves', () => {
    expect(isSacrifice('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3')).toBe(false);
    expect(isSacrifice('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4')).toBe(false);
    // Nxe5 takes a knight with a knight; the recapture is a fair trade.
    expect(isSacrifice('r1bqkb1r/pppp1ppp/5n2/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4', 'f3e5')).toBe(false);
  });
});

const labels = (moves: string[], evals: PositionEval[], context: ReviewContext = {}) =>
  reviewMoves(moves, 'white', evals, context).map((r) => r?.classification);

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
    expect(reviews[1]).toMatchObject({ color: 'black', classification: 'blunder' });
    expect(reviews[1]!.drop).toBeCloseTo(winPercent(cp(400)) - winPercent(cp(30)), 10);
    expect(reviews[2]).toBeNull();

    const black = summarize(reviews, 'black');
    expect(black.counts).toMatchObject({ inaccuracy: 0, mistake: 0, blunder: 1 });
    expect(summarize(reviews, 'white').accuracy).toBeCloseTo(100, 2);
  });

  it('calls the only good move great, and theory book', () => {
    const evals = (second: PositionEval['second']): PositionEval[] => [
      { eval: cp(20), best: 'e2e4' },
      { eval: cp(30), best: 'e7e5' },
      { eval: cp(400), best: 'd1h5', second },
      { eval: cp(420), best: 'g7g6' },
    ];
    const last = (second: PositionEval['second']) => labels(['e2e4', 'f7f6', 'd1h5'], evals(second), { inBook: (i) => i === 0 });
    expect(last(cp(0))).toEqual(['book', 'blunder', 'great']);
    // Another move wins too, there is no other move, or nobody looked at the others.
    expect(last(cp(350))[2]).toBe('best');
    expect(last(null)[2]).toBe('best');
    expect(last(undefined)[2]).toBe('best');
  });

  it('does not call giving mate great', () => {
    const evals: PositionEval[] = [
      { eval: { type: 'mate', moves: 1, winner: 'white' }, best: 'd1d8', second: cp(-500) },
      { eval: { type: 'mate', moves: 0, winner: 'white' }, best: null },
    ];
    expect(labels(['d1d8'], evals)).toEqual(['best']);
  });

  it('does not call a simple recapture great', () => {
    const fens = ['3qk3/8/8/3p4/8/8/3Q4/3RK3 w - - 0 1', '3qk3/8/8/3Q4/8/8/8/3RK3 b - - 0 1'];
    const evals: PositionEval[] = [
      { eval: cp(0), best: 'd2d5' },
      { eval: cp(0), best: 'd8d5', second: cp(900) },
      { eval: cp(0), best: 'd1d5' },
    ];
    expect(labels(['d2d5', 'd8d5'], evals, { fens })[1]).toBe('best');
    expect(labels(['d2d5', 'd8d5'], evals)[1]).toBe('great');
  });

  it('keeps book for a gambit but not for a real mistake', () => {
    const at = (after: number) =>
      labels(
        ['f2f4'],
        [
          { eval: cp(30), best: 'g1f3' },
          { eval: cp(after), best: 'e5f4' },
        ],
        { inBook: () => true },
      );
    expect(at(-50)).toEqual(['book']);
    expect(at(-200)).toEqual(['blunder']);
  });

  it('calls a chance given back a miss, and anything worse what it is', () => {
    const reply = (after: number) =>
      labels(
        ['e2e4', 'f7f6', 'a2a3'],
        [
          { eval: cp(20), best: 'e2e4' },
          { eval: cp(30), best: 'e7e5' },
          { eval: cp(400), best: 'd2d4' },
          { eval: cp(after), best: 'e7e5' },
        ],
      )[2];
    expect(reply(20)).toBe('miss');
    expect(reply(240)).toBe('mistake');
    expect(reply(-300)).toBe('blunder');
  });

  it('calls a forced mate let go a miss while the mover still stands fine', () => {
    const mate: PositionEval = { eval: { type: 'mate', moves: 2, winner: 'white' }, best: 'd1h5' };
    expect(labels(['a2a3'], [mate, { eval: cp(300), best: null }])).toEqual(['miss']);
    expect(labels(['a2a3'], [mate, { eval: cp(-300), best: null }])).toEqual(['blunder']);
  });

  it('calls a second-rate threat with one good answer tricky', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3';
    const evals = (second: PositionEval['second']): PositionEval[] => [
      { eval: cp(40), best: 'e1g1' },
      { eval: cp(-10), best: 'e8f7', second },
    ];
    expect(labels(['c4f7'], evals(cp(300)), { fens: [fen] })).toEqual(['tricky']);
    expect(labels(['c4f7'], evals(cp(0)), { fens: [fen] })).toEqual(['good']);
    // No threat at all, and a retreat.
    expect(labels(['a2a3'], evals(cp(300)), { fens: [fen] })).toEqual(['good']);
    expect(labels(['c4f1'], evals(cp(300)), { fens: [fen] })).toEqual(['good']);
  });

  it('calls a sound sacrifice brilliant', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3';
    const evals: PositionEval[] = [
      { eval: cp(40), best: 'c4f7' },
      { eval: cp(60), best: 'e8f7' },
    ];
    expect(reviewMoves(['c4f7'], 'white', evals, { fens: [fen] })[0]?.classification).toBe('brilliant');
    // Winning without it, or the only legal move: nothing to be proud of.
    for (const second of [cp(900), null]) {
      expect(labels(['c4f7'], [{ ...evals[0]!, second }, evals[1]!], { fens: [fen] })).toEqual(['best']);
    }
    // When the engine wanted castling and the sacrifice loses, it is just a blunder.
    const losing: PositionEval[] = [
      { eval: cp(40), best: 'e1g1' },
      { eval: cp(-500), best: 'e8f7' },
    ];
    expect(reviewMoves(['c4f7'], 'white', losing, { fens: [fen] })[0]?.classification).toBe('blunder');
  });

  it('labels a growing analysis the same as a finished one', () => {
    const evals: PositionEval[] = [
      { eval: cp(20), best: 'e2e4' },
      { eval: cp(30), best: 'e7e5' },
      { eval: cp(400), best: 'd2d4' },
      { eval: cp(20), best: 'e7e5' },
    ];
    const moves = ['e2e4', 'f7f6', 'a2a3'];
    const known = new WeakMap();
    for (let n = 1; n < evals.length; n++) reviewMoves(moves, 'white', evals.slice(0, n), { known });
    expect(reviewMoves(moves, 'white', evals, { known })).toEqual(reviewMoves(moves, 'white', evals));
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
});
