import { REACTION_EMOTES } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { pickSpot, type Spot } from './placement';

/** Deterministic randomness (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('pickSpot', () => {
  it('always lands on the board edge, away from the corners and never inside the board', () => {
    const random = seeded(7);
    for (const emote of REACTION_EMOTES) {
      for (let i = 0; i < 200; i++) {
        const spot = pickSpot(emote, [], random);
        expect(['top', 'right', 'bottom', 'left']).toContain(spot.edge);
        expect(spot.along).toBeGreaterThanOrEqual(0.15);
        expect(spot.along).toBeLessThanOrEqual(0.88);
      }
    }
  });

  it('keeps rising emotes on the side edges, where they have room to float up', () => {
    const random = seeded(3);
    for (let i = 0; i < 200; i++) expect(['left', 'right']).toContain(pickSpot('clap', [], random).edge);
  });

  it('moves away from reactions already showing', () => {
    const taken: Spot[] = [{ edge: 'left', along: 0.6 }];
    const random = seeded(11);
    let far = 0;
    for (let i = 0; i < 100; i++) {
      const spot = pickSpot('heart', taken, random);
      if (spot.edge === 'right' || Math.abs(spot.along - 0.6) > 0.15) far += 1;
    }
    expect(far).toBeGreaterThan(90);
  });
});
