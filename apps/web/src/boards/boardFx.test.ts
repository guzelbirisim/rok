import type { BoardCell, PieceKind } from '@rok/rules/chaos';
import { type FourPiece, ownedCosmetics } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { chaosChange, effectsPackOn, fourChange, promotionStart, tierOfValue } from './boardFx';

const VALUES: Record<PieceKind, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0, a: 12, c: 5, w: 5, m: 1, d: 3 };
const value = (kind: PieceKind) => VALUES[kind];

/** An 8x8 Chaos board from `square: piece` pairs, e.g. { 27: 'wq' } (army initial + kind). */
function board(pieces: Record<number, string>): BoardCell[] {
  const cells: BoardCell[] = Array.from({ length: 64 }, () => null);
  for (const [square, code] of Object.entries(pieces)) {
    cells[Number(square)] =
      code === '?' ? 'fog' : { army: code[0] === 'w' ? 'white' : code[0] === 'g' ? 'grey' : 'black', kind: code[1] as PieceKind };
  }
  return cells;
}

describe('effectsPackOn', () => {
  it('keeps captures plain unless the viewer owns and equips a pack', () => {
    // Nobody owns the paid pack today, whatever this device has picked.
    const everyone = ownedCosmetics(['wins-10', 'modes-3']);
    expect(effectsPackOn(null, everyone)).toBe(false);
    expect(effectsPackOn('arcadeBlast', everyone)).toBe(false);
    expect(effectsPackOn('arcadeBlast', null)).toBe(false);
  });

  it('plays an owned pack once it is equipped', () => {
    const owner = [...ownedCosmetics([]), 'arcadeBlast' as const];
    expect(effectsPackOn(null, owner)).toBe(false);
    expect(effectsPackOn('arcadeBlast', owner)).toBe(true);
  });
});

describe('tierOfValue', () => {
  it('grows from a pawn puff to an orbital strike for a queen or a king', () => {
    expect([1, 3, 5, 9, 12].map((v) => tierOfValue(v))).toEqual(['puff', 'blast', 'crash', 'orbital', 'orbital']);
    expect(tierOfValue(0, true)).toBe('orbital');
  });
});

describe('chaosChange', () => {
  it('finds the piece a move took', () => {
    const before = board({ 0: 'wr', 56: 'bq' });
    const after = board({ 56: 'wr' });
    expect(chaosChange(before, after, { from: 0, to: 56 }, value)).toEqual({
      blasts: [{ square: 56, tier: 'orbital' }],
      atomic: false,
      promotion: null,
    });
  });

  it('shows an Atomic capture as one big blast where it happened', () => {
    // A knight takes on d5 and blows up the bishop beside it, and itself.
    const before = board({ 18: 'wn', 35: 'bp', 36: 'bb', 0: 'wk', 63: 'bk' });
    const after = board({ 0: 'wk', 63: 'bk' });
    expect(chaosChange(before, after, { from: 18, to: 35 }, value)).toEqual({
      blasts: [{ square: 35, tier: 'crash' }],
      atomic: true,
      promotion: null,
      quiet: false,
    });
  });

  it('adds the explosion to our own Atomic capture once the server answers, without a second sound', () => {
    // The board already showed the knight landing on d5; the server's board has it blown up with the bishop.
    const shown = board({ 35: 'wn', 36: 'bq', 0: 'wk', 63: 'bk' });
    const server = board({ 0: 'wk', 63: 'bk' });
    expect(chaosChange(shown, server, { from: 18, to: 35 }, value)).toMatchObject({
      blasts: [{ square: 35, tier: 'orbital' }],
      atomic: true,
      quiet: true,
    });
  });

  it('counts every piece a Draughts chain jumps', () => {
    const before = board({ 0: 'wd', 9: 'bp', 27: 'bn' });
    const after = board({ 36: 'wd' });
    expect(chaosChange(before, after, { from: 0, to: 36 }, value)?.blasts).toEqual([
      { square: 9, tier: 'puff' },
      { square: 27, tier: 'blast' },
    ]);
  });

  it('reports a promotion', () => {
    const before = board({ 48: 'wp' });
    const after = board({ 56: 'wq' });
    expect(chaosChange(before, after, { from: 48, to: 56 }, value)?.promotion).toEqual({
      square: 56,
      from: 48,
      piece: { kind: 'q', owner: 'white' },
    });
  });

  it('does not count pieces of a knocked-out army turning to stone', () => {
    const before = board({ 0: 'wr', 56: 'bk', 60: 'bp' });
    const after = board({ 56: 'wr', 60: 'gp' });
    expect(chaosChange(before, after, { from: 0, to: 56 }, value)?.blasts).toEqual([{ square: 56, tier: 'orbital' }]);
  });

  it('stays quiet for a step back in a replay, a drop or our own move confirmed', () => {
    const one = board({ 8: 'wp' });
    const two = board({ 16: 'wp' });
    expect(chaosChange(two, one, { from: 0, to: 8 }, value)).toBeNull();
    expect(chaosChange(one, board({ 8: 'wp', 20: 'wn' }), { from: null, to: 20 }, value)).toBeNull();
    expect(chaosChange(two, board({ 16: 'wp' }), { from: 8, to: 16 }, value)).toBeNull();
  });

  it('sees a capture by a piece coming out of the fog', () => {
    const before = board({ 0: '?', 8: 'bn' });
    const after = board({ 0: '?', 8: 'wr' });
    expect(chaosChange(before, after, { from: 0, to: 8 }, value)?.blasts).toEqual([{ square: 8, tier: 'blast' }]);
  });
});

describe('fourChange', () => {
  const piece = (square: string, army: FourPiece['army'], type: FourPiece['type']): FourPiece => ({ square, army, type, live: true });

  it('finds the taken piece and a promotion', () => {
    const before = [piece('g7', 'red', 'p'), piece('h8', 'blue', 'r')];
    const after = [piece('h8', 'red', 'q')];
    expect(fourChange(before, after, { from: 'g7', to: 'h8' })).toEqual({
      blasts: [{ square: 'h8', tier: 'crash' }],
      atomic: false,
      promotion: { square: 'h8', from: 'g7', piece: { type: 'q', army: 'red' } },
    });
  });

  it('stays quiet when the positions are not that move apart', () => {
    const a = [piece('d2', 'red', 'n')];
    const b = [piece('e4', 'red', 'n')];
    expect(fourChange(b, a, { from: 'd2', to: 'e4' })).toBeNull();
    expect(fourChange(b, b, { from: 'd2', to: 'e4' })).toBeNull();
  });
});

describe('promotionStart', () => {
  const boardBox = { left: 0, top: 0, width: 400, height: 400 };

  it('starts beside the nearer side of the board, level with the square', () => {
    const left = promotionStart({ left: 50, top: 0, width: 50, height: 50 }, boardBox);
    expect(left.left + left.width).toBeLessThan(0);
    expect(left.top + left.height / 2).toBe(25);
    const right = promotionStart({ left: 300, top: 350, width: 50, height: 50 }, boardBox);
    expect(right.left).toBeGreaterThan(400);
    expect(right.top + right.height / 2).toBe(375);
  });
});
