import { beforeAll, describe, expect, it } from 'vitest';
import { kingBox } from '../learn/kingBox';
import { bestEndgameMove, botEndgameMove, probeEndgame, readEndgameFen, scoreEndgameMoves } from './probe';
import { buildTables, type EndgameTables } from './tables';

let tables: EndgameTables;
beforeAll(() => {
  tables = buildTables();
});

/** Longest White-to-move distance in plies, over the whole table. */
function longest(m: keyof EndgameTables): number {
  let max = 0;
  const data = tables[m].data;
  for (let i = 0; i < 1 << 18; i++) max = Math.max(max, (data[i] ?? 0) - 1);
  return max;
}

describe('endgame tables', () => {
  it('knows the longest mates: 10 moves with a queen, 16 with a rook', () => {
    expect((longest('KQK') + 1) / 2).toBe(10);
    expect((longest('KRK') + 1) / 2).toBe(16);
  });

  it('wins every legal king and queen position with White to move', () => {
    expect(probeEndgame(tables, '8/8/3k4/8/8/2Q5/8/4K3 w - - 0 1')).toEqual({ material: 'KQK', outcome: 'win', plies: 15 });
  });

  // Distances in plies checked against the Lichess tablebase (Gaviota DTM).
  it.each([
    ['8/8/8/2k3K1/8/3Q4/8/8 b - - 0 1', 'loss', 14],
    ['8/7k/3K4/1R6/8/8/8/8 b - - 0 1', 'loss', 12],
    ['8/6R1/8/6k1/8/8/8/7K b - - 0 1', 'loss', 32],
    ['8/8/8/7K/8/2k5/8/R7 b - - 0 1', 'loss', 28],
    ['8/7K/8/3Q4/8/8/4k3/8 w - - 0 1', 'win', 13],
    ['6Q1/8/6K1/8/8/k7/8/8 w - - 0 1', 'win', 11],
  ] as const)('matches the Lichess tablebase on %s', (fen, outcome, plies) => {
    expect(probeEndgame(tables, fen)).toMatchObject({ outcome, plies });
  });

  it('draws when the lone king can take an undefended piece', () => {
    expect(probeEndgame(tables, '8/4Rk1K/8/8/8/8/8/8 b - - 0 1')?.outcome).toBe('draw');
    expect(probeEndgame(tables, '8/8/8/4K3/2R5/3k4/8/8 b - - 0 1')?.outcome).toBe('draw');
  });

  it('wins from a key square whoever moves', () => {
    // Pawn on e4, king on e6 (canvas 15): d6, e6 and f6 are the key squares.
    expect(probeEndgame(tables, '8/8/4K3/8/4P3/8/8/4k3 w - - 0 1')?.outcome).toBe('win');
    expect(probeEndgame(tables, '4k3/8/4K3/8/4P3/8/8/8 b - - 0 1')?.outcome).toBe('loss');
    // Pawn on e2: the key squares are two ranks ahead, d4, e4 and f4.
    expect(probeEndgame(tables, '8/4k3/8/8/4K3/8/4P3/8 w - - 0 1')?.outcome).toBe('win');
  });

  it('turns on the opposition', () => {
    // Kings face each other with the pawn behind: whoever has to move gives way.
    expect(probeEndgame(tables, '8/4k3/8/4K3/4P3/8/8/8 w - - 0 1')?.outcome).toBe('draw');
    expect(probeEndgame(tables, '8/4k3/8/4K3/4P3/8/8/8 b - - 0 1')?.outcome).toBe('loss');
  });

  it('draws a rook pawn when the king reaches the corner', () => {
    expect(probeEndgame(tables, 'k7/8/2K5/P7/8/8/8/8 w - - 0 1')?.outcome).toBe('draw');
    expect(probeEndgame(tables, 'k7/8/1K6/P7/8/8/8/8 w - - 0 1')?.outcome).toBe('draw');
  });

  it('reads Black as the strong side by mirroring the board', () => {
    expect(readEndgameFen('8/8/8/8/4p3/4k3/8/4K3 b - - 0 1')).toMatchObject({ material: 'KPK', flipped: true, blackToMove: false });
    expect(probeEndgame(tables, '4k3/8/8/4p3/8/4k3/8/4K3 b - - 0 1')).toBeNull();
    // Mirror of "pawn on e4, king on e6".
    expect(probeEndgame(tables, '4K3/8/8/8/4p3/8/4k3/8 b - - 0 1')?.outcome).toBe('win');
    const best = bestEndgameMove(scoreEndgameMoves(tables, '8/8/3K4/8/8/2q5/8/4k3 b - - 0 1') ?? []);
    expect(best?.outcome).toBe('win');
    expect(best?.uci).toMatch(/^[a-h][1-8][a-h][1-8]$/);
  });

  it('rejects positions outside the tables', () => {
    expect(probeEndgame(tables, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBeNull();
    // Kings side by side can't happen.
    expect(probeEndgame(tables, '8/8/8/3kK3/8/8/8/Q7 w - - 0 1')).toBeNull();
  });

  it('scores promotions, including a rook when the queen stalemates', () => {
    // Black king a7 after c8=Q has no move and isn't in check; after c8=R it can still go to b7.
    const moves = scoreEndgameMoves(tables, '8/k1P5/8/K7/8/8/8/8 w - - 0 1') ?? [];
    expect(moves.find((m) => m.uci === 'c7c8q')?.outcome).toBe('draw');
    expect(moves.find((m) => m.uci === 'c7c8r')).toMatchObject({ outcome: 'win', plies: 1 });
  });

  it('plays the longest defense and the fastest win', () => {
    const fen = '8/8/3k4/8/8/2Q5/8/4K3 w - - 0 1';
    const win = bestEndgameMove(scoreEndgameMoves(tables, fen) ?? []);
    expect(win).toMatchObject({ outcome: 'win', plies: 15 });
    const defense = scoreEndgameMoves(tables, '8/8/3k4/8/2Q5/8/8/4K3 b - - 0 1') ?? [];
    const longestDefense = Math.max(...defense.map((m) => m.plies ?? 0));
    expect(bestEndgameMove(defense)?.plies).toBe(longestDefense);
  });

  it('takes the pawn when it can, and presses in a drawn position', () => {
    // Black king next to an undefended pawn.
    expect(botEndgameMove(tables, '8/8/8/8/3k4/4P3/8/K7 b - - 0 1')).toMatchObject({ uci: 'd4e3', outcome: 'draw' });
    // White can't win, but picks a move that leaves Black a way to go wrong.
    const press = botEndgameMove(tables, '8/4k3/8/4K3/4P3/8/8/8 w - - 0 1');
    // Kd5 leaves Black one drawing move (Kd7) and five losing ones.
    expect(press).toMatchObject({ uci: 'e5d5', outcome: 'draw' });
    const replies = scoreEndgameMoves(tables, '8/4k3/8/3K4/4P3/8/8/8 b - - 1 1') ?? [];
    expect(replies.filter((m) => m.outcome === 'draw').map((m) => m.uci)).toEqual(['e7d7']);
  });
});

describe('kingBox', () => {
  it('measures the canvas box: 25 squares, 20 after Qc4', () => {
    expect(kingBox('8/8/3k4/8/8/2Q5/8/4K3 w - - 0 1')?.size).toBe(25);
    expect(kingBox('8/8/3k4/8/2Q5/8/8/4K3 b - - 0 1')?.size).toBe(20);
  });

  it('opens a wall where the own king blocks it', () => {
    // Rook a4, white king d4: the 4th-rank wall stops at the king, so the king on h8 can walk round it.
    expect(kingBox('7k/8/8/8/R2K4/8/8/8 w - - 0 1')?.size).toBe(53);
  });

  it('works with Black attacking and ignores other material', () => {
    // Black rook c3 against the white king on g1: d1 to h2.
    expect(kingBox('8/8/8/8/8/2r5/8/k5K1 w - - 0 1')?.size).toBe(10);
    expect(kingBox('8/8/3k4/8/8/2Q5/4P3/4K3 w - - 0 1')).toBeNull();
    expect(kingBox('8/8/3k4/8/8/2N5/8/4K3 w - - 0 1')).toBeNull();
  });
});
