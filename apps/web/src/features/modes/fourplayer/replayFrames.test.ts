import type { FourPiece, ReplayOf } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { endMarksOf } from './fourEnd';
import { buildFourReplay } from './replayFrames';

const replay: ReplayOf<'fourplayer'> = {
  version: 1,
  start: { variant: 'ffa', empty: ['blue'], timeControl: { initialMs: 60_000, incrementMs: 2_000 } },
  moves: [
    { by: 'red', move: { action: { type: 'move', uci: 'h2h3' }, rolls: [] }, at: 2_000 },
    { by: 'yellow', move: { action: { type: 'move', uci: 'g13g12' }, rolls: [] }, at: 5_000 },
    { by: 'green', move: { action: { type: 'move', uci: 'm8l8' }, rolls: [] }, at: 5_500 },
    { by: 'red', move: { action: { type: 'resign', reason: 'timeout' }, rolls: [] }, at: 65_500 },
    { by: 'yellow', move: { action: { type: 'resign', reason: 'resigned' }, rolls: [0.5] }, at: 70_000 },
  ],
};

describe('4 Player Chess replay frames', () => {
  it('rebuilds every position of a 1v1v1 with clocks, eliminations and points', () => {
    const frames = buildFourReplay(replay)!;
    expect(frames).toHaveLength(6);
    expect(frames[0]!.pieces).toHaveLength(48);
    expect(frames[0]!.clocks).toEqual({ red: 60_000, blue: 60_000, yellow: 60_000, green: 60_000 });
    expect(frames[1]!.clocks?.red).toBe(60_000);
    expect(frames[2]!.clocks?.yellow).toBe(59_000);
    expect(frames[3]!.clocks?.green).toBe(61_500);
    // Red's 60 s ran out between Green's move and the flag.
    expect(frames[4]!.clocks?.red).toBe(0);
    expect(frames[4]!.step).toEqual({ army: 'red', action: { type: 'resign', reason: 'timeout' } });
    expect(frames[4]!.events).toEqual([{ kind: 'out', ply: 3, army: 'red', reason: 'timeout', by: null }]);
    const last = frames[5]!;
    expect(last.outcome).toEqual({ winners: ['green'], reason: 'resign', draw: false, loser: 'yellow' });
    expect(last.turn).toBeNull();
    expect(last.players.red).toMatchObject({ status: 'zombie', reason: 'timeout' });
    expect(last.events.some((e) => e.kind === 'score' && e.army === 'green' && e.reason === 'last-standing')).toBe(true);
    expect(last.pieces.filter((p) => p.army === 'yellow' && p.live).map((p) => p.type)).toEqual(['k']);
  });

  it('refuses a format it does not know', () => {
    expect(buildFourReplay({ ...replay, version: 2 })).toBeNull();
  });
});

describe('4 Player Chess end marks', () => {
  const kings: FourPiece[] = [
    { square: 'h1', army: 'red', type: 'k', live: true },
    { square: 'a7', army: 'blue', type: 'k', live: true },
    { square: 'g14', army: 'yellow', type: 'k', live: true },
    { square: 'n8', army: 'green', type: 'k', live: true },
  ];

  it('marks the mated king red and the winning team gold', () => {
    expect(endMarksOf(kings, { winners: ['blue', 'green'], reason: 'checkmate', draw: false, loser: 'red' }, null)).toEqual([
      { square: 'h1', tone: 'loss' },
      { square: 'a7', tone: 'win' },
      { square: 'n8', tone: 'win' },
    ]);
  });

  it('marks where a king was taken, and nothing on a draw', () => {
    const taken = endMarksOf(
      kings.slice(1),
      { winners: ['blue', 'green'], reason: 'king-captured', draw: false, loser: 'red' },
      { to: 'h1' },
    );
    expect(taken[0]).toEqual({ square: 'h1', tone: 'loss' });
    expect(endMarksOf(kings, { winners: [], reason: 'stalemate', draw: true, loser: 'red' }, null)).toEqual([]);
  });
});
