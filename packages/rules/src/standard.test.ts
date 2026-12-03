import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { hasMatingMaterial, parsePgn, START_FEN } from './standard';

describe('hasMatingMaterial', () => {
  const can = (fen: string, side: 'white' | 'black') => hasMatingMaterial(new Chess(fen), side);

  it('says a lone king or a lone minor against a bare king cannot mate', () => {
    expect(can('8/8/8/4k3/8/8/8/4K3 w - - 0 1', 'white')).toBe(false);
    expect(can('8/8/8/4k3/8/8/8/4KN2 w - - 0 1', 'white')).toBe(false);
  });

  it('lets a lone minor mate when the other side has pieces that can box its king in', () => {
    expect(can('8/8/8/4k3/4p3/8/8/4KN2 w - - 0 1', 'white')).toBe(true);
  });

  it('counts pawns, major pieces and two minors', () => {
    expect(can('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1', 'white')).toBe(true);
    expect(can('8/8/8/4k3/8/8/8/3BKB2 w - - 0 1', 'white')).toBe(true);
    expect(can('8/8/8/4k3/8/8/8/4K2R w - - 0 1', 'black')).toBe(false);
  });
});

describe('parsePgn', () => {
  it('starts from the FEN tag even when the tag name is lowercase', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const parsed = parsePgn(`[fen "${fen}"]\n[setup "1"]\n\n1. e4 *`);
    expect(parsed.initialFen).toBe(fen);
    expect(parsed.moves).toEqual(['e2e4']);
  });

  it('uses the standard start without a FEN tag', () => {
    expect(parsePgn('1. e4 e5 *').initialFen).toBe(START_FEN);
  });
});
