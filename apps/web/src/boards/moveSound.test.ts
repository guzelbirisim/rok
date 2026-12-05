import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { playedBetween } from './moveSound';

function after(fen: string, san: string): { fen: string; from: string; to: string } {
  const chess = new Chess(fen);
  const m = chess.move(san);
  return { fen: chess.fen(), from: m.from, to: m.to };
}

const START = new Chess().fen();

describe('playedBetween', () => {
  it('plays a plain move', () => {
    const next = after(START, 'e4');
    expect(playedBetween(START, next.fen, next)).toEqual({ sound: 'move', blasts: [], atomic: false, promotion: null });
  });

  it('plays a capture, sized by what was taken', () => {
    const before = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    const next = after(before, 'exd5');
    expect(playedBetween(before, next.fen, next)).toMatchObject({ sound: 'capture', blasts: [{ square: 'd5', tier: 'puff' }] });
    const queen = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1';
    const take = after(queen, 'Rxd5');
    expect(playedBetween(queen, take.fen, take)?.blasts).toEqual([{ square: 'd5', tier: 'orbital' }]);
  });

  it('blasts the pawn taken en passant on its own square', () => {
    const before = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2';
    const next = after(before, 'exd6');
    expect(playedBetween(before, next.fen, next)?.blasts).toEqual([{ square: 'd5', tier: 'puff' }]);
  });

  it('plays castling', () => {
    const before = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const next = after(before, 'O-O');
    expect(playedBetween(before, next.fen, next)?.sound).toBe('castle');
  });

  it('prefers check over capture but still reports what was taken', () => {
    const before = '4k3/8/8/8/8/8/4q3/4RK2 w - - 0 1';
    const next = after(before, 'Rxe2+');
    expect(playedBetween(before, next.fen, next)).toMatchObject({ sound: 'check', blasts: [{ square: 'e2', tier: 'orbital' }] });
  });

  it('tells promotions apart by the resulting position', () => {
    const before = '8/P7/8/8/8/8/8/k6K w - - 0 1';
    const next = after(before, 'a8=N');
    expect(playedBetween(before, next.fen, next)).toMatchObject({
      sound: 'move',
      promotion: { square: 'a8', from: 'a7', piece: { type: 'n', side: 'white' } },
    });
  });

  it('stays quiet when the positions are not one move apart', () => {
    const two = after(after(START, 'e4').fen, 'e5');
    expect(playedBetween(START, two.fen, two)).toBeNull();
  });

  it('stays quiet for an invalid previous position', () => {
    expect(playedBetween('not a fen', START, { from: 'e2', to: 'e4' })).toBeNull();
  });
});
