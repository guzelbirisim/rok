import { createConfig, findMove, newGame, play, toFen, viewFor } from '@rok/rules/chaos';
import type { ChaosReplay, GameRecord } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { buildChaosReplay } from './replayFrames';

const config = createConfig({ variant: 'crazyhouse', guests: false, fog: true, draft: false }, { format: 'duel', seed: 7 });
const MOVES = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'P@e4'];

const record = (extra: Partial<GameRecord>): GameRecord => ({
  id: 'g1',
  mode: 'chaos',
  origin: 'live',
  white: { kind: 'external', name: 'A' },
  black: { kind: 'external', name: 'B' },
  timeControl: null,
  initialFen: toFen(newGame(config)),
  moves: MOVES,
  moveTimes: null,
  result: '1-0',
  termination: 'resign',
  source: null,
  sessionId: null,
  guildId: null,
  createdAt: 0,
  endedAt: 1,
  meta: { chaos: { variant: 'crazyhouse', guests: false, fog: true, draft: false, label: 'Chaos · Crazyhouse + Fog', reason: 'resign' } },
  ...extra,
});

const replay: ChaosReplay = {
  version: 1,
  start: { config, placements: null },
  moves: MOVES.map((move, i) => ({ by: i % 2 ? 'black' : 'white', move, at: (i + 1) * 1000 })),
};

function finalGame() {
  let game = newGame(config);
  for (const id of MOVES) game = play(game, findMove(game, id)!);
  return game;
}

describe('buildChaosReplay', () => {
  it('replays every move with the fog lifted and pockets shown, drops included', () => {
    const { frames, sans } = buildChaosReplay(record({}), replay);
    expect(frames).toHaveLength(MOVES.length + 1);
    expect(sans.at(-1)).toBe('P@e4');
    const last = frames.at(-1)!;
    expect(last.fogged).toBe(false);
    expect(last.board).toBe(viewFor(finalGame(), null).board);
    expect(frames[3]?.armies.find((a) => a.id === 'white')?.pocket).toEqual({ p: 1 });
  });

  it('replays games stored before replays from their engine FEN', () => {
    const { frames } = buildChaosReplay(record({}), null);
    expect(frames.at(-1)?.board).toBe(viewFor(finalGame(), null).board);
  });

  it('stops at a move the engine cannot play', () => {
    const { frames, sans } = buildChaosReplay(record({ moves: ['e2e4', 'e2e4', 'd7d5'] }), null);
    expect(frames).toHaveLength(2);
    expect(sans).toEqual(['e4']);
  });
});
