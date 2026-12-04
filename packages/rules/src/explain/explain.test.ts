import { describe, expect, it } from 'vitest';
import type { Eval } from '../analysis';
import { chanceBand, detectMotifs, explainMove } from '.';

const cp = (value: number): Eval => ({ type: 'cp', value });
const mate = (moves: number, winner: 'white' | 'black'): Eval => ({ type: 'mate', moves, winner });

describe('detectMotifs: mate', () => {
  it('spots a plain checkmate', () => {
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const [hit] = detectMotifs(fen, 'h5f7');
    expect(hit).toMatchObject({ motif: 'mate', san: 'Qxf7#', piece: 'queen', targets: [{ square: 'e8', piece: 'king' }] });
    expect(hit?.squares).toEqual(['f7', 'e8']);
  });

  it('calls a rook mate along a boxed-in home rank a back-rank mate', () => {
    const [hit] = detectMotifs('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8');
    expect(hit).toMatchObject({ motif: 'back-rank', san: 'Ra8#', piece: 'rook', targets: [{ square: 'g8', piece: 'king' }] });
  });

  it('works for Black mating on the first rank', () => {
    const [hit] = detectMotifs('4r1k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', 'e8e1');
    expect(hit?.motif).toBe('back-rank');
  });

  it('does not report a back-rank check the king can escape', () => {
    expect(detectMotifs('6k1/5pp1/7p/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toEqual([]);
  });

  it('does not call a mate from the seventh rank a back-rank mate', () => {
    const [hit] = detectMotifs('6k1/5p1p/5PpQ/8/8/8/8/6K1 w - - 0 1', 'h6g7');
    expect(hit?.motif).toBe('mate');
  });
});

describe('detectMotifs: hanging', () => {
  it('takes an undefended piece', () => {
    const [hit] = detectMotifs('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5');
    expect(hit).toMatchObject({ motif: 'hanging', gain: 3, piece: 'rook', targets: [{ square: 'd5', piece: 'knight' }] });
  });

  it('counts a cheaper piece taking a defended one', () => {
    const [hit] = detectMotifs('4k3/8/4p3/3n4/4P3/8/8/4K3 w - - 0 1', 'e4d5');
    expect(hit).toMatchObject({ motif: 'hanging', gain: 2, targets: [{ square: 'd5', piece: 'knight' }] });
  });

  it('ignores an even trade', () => {
    expect(detectMotifs('8/8/4k3/3r4/8/8/8/3RK3 w - - 0 1', 'd1d5')).toEqual([]);
  });

  it('knows the king cannot take back on a covered square', () => {
    const [hit] = detectMotifs('8/8/4k3/3r4/8/8/B7/3RK3 w - - 0 1', 'd1d5');
    expect(hit).toMatchObject({ motif: 'hanging', gain: 5 });
  });

  it('finds the pawn taken en passant', () => {
    const [hit] = detectMotifs('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'e5d6');
    expect(hit).toMatchObject({ motif: 'hanging', gain: 1, targets: [{ square: 'd5', piece: 'pawn' }] });
  });
});

describe('detectMotifs: fork', () => {
  it('finds a knight fork of king and rook', () => {
    const [hit] = detectMotifs('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7');
    expect(hit?.motif).toBe('fork');
    expect(hit?.san).toBe('Nc7+');
    expect(hit?.targets).toEqual(
      expect.arrayContaining([
        { square: 'e8', piece: 'king' },
        { square: 'a8', piece: 'rook' },
      ]),
    );
    expect(hit?.targets).toHaveLength(2);
  });

  it('finds a pawn fork of two minor pieces', () => {
    const [hit] = detectMotifs('4k3/8/2n1b3/8/3P4/8/8/4K3 w - - 0 1', 'd4d5');
    expect(hit?.motif).toBe('fork');
    expect(hit?.targets.map((t) => t.piece).sort()).toEqual(['bishop', 'knight']);
  });

  it('ignores a fork of two pawns', () => {
    expect(detectMotifs('4k3/8/2p1p3/8/8/1N6/8/4K3 w - - 0 1', 'b3d4')).toEqual([]);
  });

  it('ignores a queen hitting two defended minor pieces', () => {
    expect(detectMotifs('6k1/3p1p2/2n1b3/8/8/8/8/4K2Q w - - 0 1', 'h1e4')).toEqual([]);
  });

  it('puts a fork before winning a little material with the same move', () => {
    const hits = detectMotifs('4k3/8/2r1b3/3n4/4P3/8/8/4K3 w - - 0 1', 'e4d5');
    expect(hits.map((h) => h.motif)).toEqual(['fork', 'hanging']);
  });
});

describe('detectMotifs: pin', () => {
  it('pins a knight to the king', () => {
    const [hit] = detectMotifs('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5');
    expect(hit).toMatchObject({
      motif: 'pin',
      piece: 'bishop',
      targets: [
        { square: 'c6', piece: 'knight' },
        { square: 'e8', piece: 'king' },
      ],
    });
    expect(hit?.squares).toEqual(['b5', 'c6', 'e8']);
  });

  it('pins a knight to the queen', () => {
    const [hit] = detectMotifs('3q2k1/8/8/3n4/8/8/8/R5K1 w - - 0 1', 'a1d1');
    expect(hit).toMatchObject({ motif: 'pin', targets: [{ square: 'd5' }, { square: 'd8', piece: 'queen' }] });
  });

  it('ignores a line with the bigger piece in front', () => {
    expect(detectMotifs('3n2k1/8/8/3q4/8/8/8/R5K1 w - - 0 1', 'a1d1')).toEqual([]);
  });

  it('ignores a pin that was already there', () => {
    expect(detectMotifs('3q2k1/8/8/3n4/8/8/8/3R2K1 w - - 0 1', 'd1d2')).toEqual([]);
  });
});

describe('explainMove', () => {
  it('explains a back-rank mate the move allowed', () => {
    const e = explainMove({
      fen: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      played: 'd1d7',
      best: 'g1f1',
      reply: 'e8e1',
      before: cp(0),
      after: mate(1, 'black'),
    });
    expect(e).toMatchObject({ id: 'back-rank', via: 'allowed', mover: 'white', mateIn: 1, bestSan: 'Kf1' });
    expect(e.squares).toEqual(['e1', 'g1']);
    expect(e.chances.after).toBe(0);
  });

  it('explains a longer mate the move allowed', () => {
    const e = explainMove({
      fen: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      played: 'h2h3',
      best: null,
      reply: null,
      before: cp(0),
      after: mate(3, 'black'),
    });
    expect(e).toMatchObject({ id: 'allowed-mate', via: 'allowed', mateIn: 3, motif: null, bestSan: null });
  });

  it('does not blame a move for a mate that was already coming', () => {
    const e = explainMove({
      fen: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      played: 'h2h3',
      best: 'g1f1',
      before: mate(4, 'black'),
      after: mate(3, 'black'),
    });
    expect(e.id).toBe('swing');
  });

  it('explains a missed back-rank mate', () => {
    const e = explainMove({
      fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
      played: 'h2h3',
      best: 'a1a8',
      before: mate(1, 'white'),
      after: cp(300),
    });
    expect(e).toMatchObject({ id: 'back-rank', via: 'missed', mateIn: 1, bestSan: 'Ra8#' });
  });

  it('explains a missed longer mate', () => {
    const e = explainMove({
      fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
      played: 'h2h3',
      best: 'a1a7',
      before: mate(3, 'white'),
      after: cp(300),
    });
    expect(e).toMatchObject({ id: 'missed-mate', via: 'missed', mateIn: 3, bestSan: 'Ra7' });
  });

  it('explains a piece left hanging', () => {
    const e = explainMove({
      fen: '4k3/8/4p3/8/8/2N5/8/4K3 w - - 0 1',
      played: 'c3d5',
      best: 'c3e4',
      reply: 'e6d5',
      before: cp(300),
      after: cp(-50),
    });
    expect(e).toMatchObject({ id: 'hanging', via: 'allowed', motif: { san: 'exd5', targets: [{ square: 'd5', piece: 'knight' }] } });
  });

  it('does not call a fair trade a hanging piece', () => {
    const e = explainMove({
      fen: '4k3/1p6/2n5/8/8/8/6B1/4K3 w - - 0 1',
      played: 'g2c6',
      best: null,
      reply: 'b7c6',
      before: cp(0),
      after: cp(-120),
    });
    expect(e.id).toBe('swing');
  });

  it('explains a fork the move allowed', () => {
    const e = explainMove({
      fen: '4k3/8/8/8/3n4/8/7P/R3K3 w - - 0 1',
      played: 'h2h3',
      best: 'a1a4',
      reply: 'd4c2',
      before: cp(0),
      after: cp(-400),
    });
    expect(e).toMatchObject({ id: 'fork', via: 'allowed', motif: { san: 'Nc2+', piece: 'knight' } });
  });

  it('explains a pin the move allowed', () => {
    const e = explainMove({
      fen: '4k3/4b3/8/8/8/2N5/3P4/4K3 w - - 0 1',
      played: 'd2d4',
      best: 'd2d3',
      reply: 'e7b4',
      before: cp(0),
      after: cp(-150),
    });
    expect(e).toMatchObject({
      id: 'pin',
      via: 'allowed',
      motif: {
        targets: [
          { square: 'c3', piece: 'knight' },
          { square: 'e1', piece: 'king' },
        ],
      },
    });
  });

  it('explains a missed fork', () => {
    const e = explainMove({
      fen: 'r3k3/8/8/1N6/8/8/7P/4K3 w - - 0 1',
      played: 'h2h3',
      best: 'b5c7',
      before: cp(500),
      after: cp(0),
    });
    expect(e).toMatchObject({ id: 'fork', via: 'missed', bestSan: 'Nc7+' });
  });

  it('explains a missed free piece', () => {
    const e = explainMove({
      fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1',
      played: 'e1e2',
      best: 'd1d5',
      before: cp(600),
      after: cp(0),
    });
    expect(e).toMatchObject({ id: 'hanging', via: 'missed', squares: ['d5'] });
  });

  it('does not say a piece was missed when another piece took it', () => {
    const e = explainMove({
      fen: '4k3/8/8/3n4/8/8/B7/3RK3 w - - 0 1',
      played: 'a2d5',
      best: 'd1d5',
      before: cp(600),
      after: cp(500),
    });
    expect(e.id).toBe('swing');
  });

  it('prefers what the move allowed over what it missed', () => {
    const e = explainMove({
      fen: 'r3k3/8/8/1N6/3n4/8/7P/R3K3 w - - 0 1',
      played: 'h2h3',
      best: 'b5c7',
      reply: 'd4c2',
      before: cp(300),
      after: cp(-300),
    });
    expect(e).toMatchObject({ id: 'fork', via: 'allowed' });
  });

  it('falls back to the swing, from the mover’s side', () => {
    const e = explainMove({
      fen: '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1',
      played: 'e8d7',
      best: 'e8e7',
      before: cp(-300),
      after: cp(0),
    });
    expect(e).toMatchObject({ id: 'swing', via: null, mover: 'black', motif: null, bestSan: 'Ke7', squares: [] });
    expect(e.bands).toEqual({ before: 'better', after: 'even' });
    expect(e.chances.before).toBeGreaterThan(70);
  });
});

describe('chanceBand', () => {
  it('names winning chances', () => {
    expect([100, 85, 84, 60, 59, 50, 41, 40, 16, 15, 0].map(chanceBand)).toEqual([
      'winning',
      'winning',
      'better',
      'better',
      'even',
      'even',
      'even',
      'worse',
      'worse',
      'losing',
      'losing',
    ]);
  });
});
