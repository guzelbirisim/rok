import { describe, expect, it } from 'vitest';
import { assignRoom, EXPERIMENT_IDS, EXPERIMENTS, roomDraw, SURVEYS, variantFor, variantsOf } from './experiments';
import { roomIdOf } from './roomIds';

const rooms = Array.from({ length: 4000 }, (_, i) =>
  roomIdOf(i % 2 ? { kind: 'web', code: `Room${i}` } : { kind: 'discord', instanceId: `i-${i}-x` }),
);

describe('experiment assignment', () => {
  it('gives a room the same variants and surveys every time, on every server and release', () => {
    const key = roomIdOf({ kind: 'discord', instanceId: 'i-1234-abc' });
    expect(assignRoom(key)).toEqual(assignRoom(key));
    // Pinned: a change to the hash would reshuffle every live room mid-session.
    expect(roomDraw('exp:clockPosition', 'd:i-1234-abc')).toBeCloseTo(0.6334085688, 9);
  });

  it('depends on the room, not on anything else, and splits rooms by weight', () => {
    const counts = { board: 0, panel: 0 };
    for (const room of rooms) counts[variantFor('clockPosition', room)]++;
    // Equal weights: each variant within a few percent of half.
    expect(counts.board / rooms.length).toBeGreaterThan(0.46);
    expect(counts.panel / rooms.length).toBeGreaterThan(0.46);
    // A Discord instance and a website room with the same text are different rooms.
    const differ = rooms.some((_, i) => variantFor('clockPosition', `d:K${i}`) !== variantFor('clockPosition', `w:K${i}`));
    expect(differ).toBe(true);
  });

  it('draws experiments and surveys independently of each other', () => {
    const asked = rooms.filter((room) => assignRoom(room).surveys.includes('gameFeel'));
    expect(asked.length / rooms.length).toBeGreaterThan(SURVEYS.gameFeel.sample - 0.03);
    expect(asked.length / rooms.length).toBeLessThan(SURVEYS.gameFeel.sample + 0.03);
    const panel = asked.filter((room) => variantFor('clockPosition', room) === 'panel').length;
    expect(panel / asked.length).toBeGreaterThan(0.4);
    expect(panel / asked.length).toBeLessThan(0.6);
  });

  it('only ever hands out variants of active registry experiments', () => {
    const active = EXPERIMENT_IDS.filter((id) => EXPERIMENTS[id].active);
    for (const room of rooms.slice(0, 200)) {
      const { variants } = assignRoom(room);
      expect(Object.keys(variants)).toEqual(active);
      for (const id of active) expect(variantsOf(id)).toContain(variants[id]);
    }
  });
});
