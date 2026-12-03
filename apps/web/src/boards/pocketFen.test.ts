import { describe, expect, it } from 'vitest';
import { fenAfterDrop } from './pocketFen';

describe('fenAfterDrop', () => {
  it('places the piece, passes the turn and clears en passant', () => {
    expect(fenAfterDrop('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2', 'N', 'h3')).toBe(
      'rnbqkbnr/ppp1pppp/8/3p4/4P3/7N/PPPP1PPP/RNBQKBNR b KQkq - 1 2',
    );
  });

  it('counts a full move after black and resets the halfmove clock for pawns', () => {
    expect(fenAfterDrop('4k3/8/8/8/8/8/8/4K3 b - - 7 30', 'p', 'a5')).toBe('4k3/8/8/p7/8/8/8/4K3 w - - 0 31');
  });
});
