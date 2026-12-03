import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { moveSoundBetween } from './moveSound';

function after(fen: string, san: string): { fen: string; from: string; to: string } {
  const chess = new Chess(fen);
  const m = chess.move(san);
  return { fen: chess.fen(), from: m.from, to: m.to };
}

const START = new Chess().fen();

describe('moveSoundBetween', () => {
  it('plays a plain move', () => {
    const next = after(START, 'e4');
    expect(moveSoundBetween(START, next.fen, next)).toBe('move');
  });

  it('plays a capture', () => {
    const before = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    const next = after(before, 'exd5');
    expect(moveSoundBetween(before, next.fen, next)).toBe('capture');
  });

  it('plays castling', () => {
    const before = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const next = after(before, 'O-O');
    expect(moveSoundBetween(before, next.fen, next)).toBe('castle');
  });

  it('prefers check over capture', () => {
    const before = '4k3/8/8/8/8/8/4q3/4RK2 w - - 0 1';
    const next = after(before, 'Rxe2+');
    expect(moveSoundBetween(before, next.fen, next)).toBe('check');
  });

  it('tells promotions apart by the resulting position', () => {
    const before = '8/P7/8/8/8/8/8/k6K w - - 0 1';
    const next = after(before, 'a8=N');
    expect(moveSoundBetween(before, next.fen, next)).toBe('move');
  });

  it('stays silent when the positions are not one move apart', () => {
    const two = after(after(START, 'e4').fen, 'e5');
    expect(moveSoundBetween(START, two.fen, two)).toBeNull();
  });

  it('stays silent for an invalid previous position', () => {
    expect(moveSoundBetween('not a fen', START, { from: 'e2', to: 'e4' })).toBeNull();
  });
});
