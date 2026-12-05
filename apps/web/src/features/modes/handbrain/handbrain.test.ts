import type { HandBrainReplay } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { decideHandPremove, piecesOnBoard } from './premove';
import { callsPerMove } from './replayCalls';

describe('hand premoves', () => {
  it('waits while the brain picks, plays a move that fits the call, and drops one that does not', () => {
    const queued = { from: 'g1', to: 'f3' };
    expect(decideHandPremove([], queued)).toEqual({ kind: 'wait' });
    expect(decideHandPremove(['b1c3', 'g1f3'], queued)).toEqual({ kind: 'play', move: { from: 'g1', to: 'f3' } });
    // The brain called a pawn: the knight move is gone.
    expect(decideHandPremove(['e2e4', 'd2d4'], queued)).toEqual({ kind: 'drop' });
  });

  it('promotes to a queen unless another piece was chosen', () => {
    const legal = ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n'];
    expect(decideHandPremove(legal, { from: 'a7', to: 'a8' })).toEqual({ kind: 'play', move: { from: 'a7', to: 'a8', promotion: 'q' } });
    expect(decideHandPremove(legal, { from: 'a7', to: 'a8', promotion: 'n' })).toEqual({
      kind: 'play',
      move: { from: 'a7', to: 'a8', promotion: 'n' },
    });
  });

  it('lists the piece types a side still has, for calling ahead', () => {
    expect(piecesOnBoard('4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1', 'white')).toEqual(['p', 'r', 'k']);
    expect(piecesOnBoard('4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1', 'black')).toEqual(['k']);
  });
});

describe('hand and brain replays', () => {
  it("pairs each move with its brain's call, and marks a solo player's moves as uncalled", () => {
    const replay: HandBrainReplay = {
      version: 1,
      start: { fen: 'start', timeControl: null, solo: 'white' },
      moves: [
        { by: 'white-hand', at: 1_000, move: { kind: 'move', uci: 'f2f3', san: 'f3', piece: 'p' } },
        { by: 'black-brain', at: 4_000, move: { kind: 'pick', piece: 'p' } },
        { by: 'black-hand', at: 5_000, move: { kind: 'move', uci: 'e7e5', san: 'e5', piece: 'p' } },
      ],
    };
    expect(callsPerMove(replay)).toEqual([
      { piece: 'p', called: false, thinkMs: null },
      { piece: 'p', called: true, thinkMs: 3_000 },
    ]);
  });
});
