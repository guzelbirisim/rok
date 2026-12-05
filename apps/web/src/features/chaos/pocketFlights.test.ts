import type { ArmyId, BoardCell, Pocket } from '@rok/rules/chaos';
import { describe, expect, it } from 'vitest';
import { landedPocket, type PocketSnapshot, pocketFlights, pocketSize } from './pocketFlights';

const board = (pieces: Record<number, BoardCell>): BoardCell[] => Array.from({ length: 64 }, (_, sq) => pieces[sq] ?? null);
const snap = (pieces: Record<number, BoardCell>, pockets: [ArmyId, Pocket | null][]): PocketSnapshot => ({
  cells: board(pieces),
  pockets: new Map(pockets),
});

const E4 = 28;
const D5 = 35;

describe('pocketFlights', () => {
  it('flies a captured piece from its square into the capturer’s pocket', () => {
    const before = snap({ [E4]: { army: 'white', kind: 'p' }, [D5]: { army: 'black', kind: 'n' } }, [
      ['white', {}],
      ['black', {}],
    ]);
    const after = snap({ [D5]: { army: 'white', kind: 'p' } }, [
      ['white', { n: 1 }],
      ['black', {}],
    ]);
    expect(pocketFlights(before, after, D5, 3)).toEqual([
      { id: '3:white:n:0', owner: 'white', kind: 'n', from: D5, piece: { army: 'black', kind: 'n' } },
    ]);
  });

  it('pockets a promoted piece as a pawn, still drawn as the piece it was', () => {
    const queen = { army: 'black', kind: 'q', promoted: true } as const;
    const before = snap({ 0: { army: 'white', kind: 'r' }, 8: queen }, [
      ['white', { p: 1 }],
      ['black', {}],
    ]);
    const after = snap({ 8: { army: 'white', kind: 'r' } }, [
      ['white', { p: 2 }],
      ['black', {}],
    ]);
    expect(pocketFlights(before, after, 8, 'x')).toEqual([{ id: 'x:white:p:0', owner: 'white', kind: 'p', from: 8, piece: queen }]);
  });

  it('flies every piece a draughts chain takes', () => {
    const before = snap({ 9: { army: 'white', kind: 'm' }, 18: { army: 'black', kind: 'p' }, 34: { army: 'black', kind: 'p' } }, [
      ['white', {}],
      ['black', {}],
    ]);
    const after = snap({ 43: { army: 'white', kind: 'm' } }, [
      ['white', { p: 2 }],
      ['black', {}],
    ]);
    expect(
      pocketFlights(before, after, 43, 1)
        .map((f) => f.from)
        .sort(),
    ).toEqual([18, 34]);
  });

  it('has no flight for drops, quiet moves or a pocket hidden by fog', () => {
    const before = snap({ [E4]: { army: 'white', kind: 'p' } }, [
      ['white', { n: 1 }],
      ['black', null],
    ]);
    const dropped = snap({ [E4]: { army: 'white', kind: 'p' }, 20: { army: 'white', kind: 'n' } }, [
      ['white', {}],
      ['black', null],
    ]);
    expect(pocketFlights(before, dropped, 20, 1)).toEqual([]);
    const fogged = snap({ [E4]: 'fog' }, [
      ['white', { n: 1 }],
      ['black', { p: 1 }],
    ]);
    expect(pocketFlights(before, fogged, null, 1)).toEqual([]);
  });
});

describe('landedPocket', () => {
  it('holds back pieces still in the air', () => {
    const flying = [{ id: 'a', owner: 'white', kind: 'n', from: 1, piece: { army: 'black', kind: 'n' } }] as const;
    expect(landedPocket({ n: 2, p: 1 }, 'white', flying)).toEqual({ n: 1, p: 1 });
    expect(landedPocket({ n: 1 }, 'black', flying)).toEqual({ n: 1 });
  });
});

describe('pocketSize', () => {
  it('counts every piece', () => {
    expect(pocketSize({ p: 2, q: 1 })).toBe(3);
    expect(pocketSize(null)).toBe(0);
  });
});
