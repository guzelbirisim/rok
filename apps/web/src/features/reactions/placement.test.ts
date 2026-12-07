import { describe, expect, it } from 'vitest';
import {
  type BoardTurns,
  fromScreen,
  landingOf,
  nameSide,
  nearestSpot,
  pickSpot,
  placeOf,
  type ReactionMotion,
  type Spot,
  toScreen,
} from './placement';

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

const TURNS: BoardTurns[] = [0, 1, 2, 3];
/** The middle of a square on an 8x8 board drawn from White's side ('e4': file 4, rank 3). */
const square = (file: number, rank: number) => [(file + 0.5) / 8, 1 - (rank + 0.5) / 8] as const;
const FALLBACK: Spot = { edge: 'left', along: 0.5 };

describe('placement on the board', () => {
  it('lands on the same square for White and Black', () => {
    const e4 = square(4, 3);
    // White taps e4 on their screen; Black's board is turned around, so e4 is at the mirrored spot there.
    const sent = placeOf(e4, 0);
    expect(sent).toEqual({ on: 'board', x: e4[0], y: e4[1] });
    const onBlack = landingOf(sent, 2, FALLBACK);
    expect(onBlack).toMatchObject({ on: 'board' });
    if (onBlack.on !== 'board') return;
    expect(onBlack.x).toBeCloseTo(1 - e4[0]);
    expect(onBlack.y).toBeCloseTo(1 - e4[1]);

    // And back: Black taps there, White sees e4.
    const fromBlack = placeOf([onBlack.x, onBlack.y], 2);
    expect(fromBlack.x).toBeCloseTo(e4[0]);
    expect(fromBlack.y).toBeCloseTo(e4[1]);
  });

  it('turns a quarter for each army in 4 Player Chess and comes back whole', () => {
    // Red's bottom left corner is the bottom right corner on Blue's screen (Blue sits at the bottom there).
    expect(toScreen([0, 1], 1)).toEqual([1, 1]);
    for (const turns of TURNS) {
      const [x, y] = fromScreen(toScreen([0.13, 0.81], turns), turns);
      expect(x).toBeCloseTo(0.13);
      expect(y).toBeCloseTo(0.81);
    }
  });

  it('drops outside the board onto the nearest point of the frame, turned the same way', () => {
    // Dropped left of White's board, level with the 6th rank: Black sees it on the right, level with the same rank.
    const sent = placeOf([-0.3, 0.3], 0);
    expect(sent).toEqual({ on: 'frame', x: 0, y: 0.3 });
    expect(landingOf(sent, 0, FALLBACK)).toEqual({ on: 'frame', spot: { edge: 'left', along: 0.3 } });
    const onBlack = landingOf(sent, 2, FALLBACK);
    expect(onBlack.on === 'frame' && onBlack.spot.edge).toBe('right');
    expect(onBlack.on === 'frame' && onBlack.spot.along).toBeCloseTo(0.7);
  });

  it('keeps frame spots off the corners', () => {
    expect(nearestSpot([0, 0])).toEqual({ edge: 'left', along: 0.08 });
    expect(nearestSpot([0.99, 0.5])).toEqual({ edge: 'right', along: 0.5 });
    expect(nearestSpot([0.5, 0.97])).toEqual({ edge: 'bottom', along: 0.5 });
  });

  it('uses the random frame spot without a place or without a known orientation', () => {
    expect(landingOf(null, 0, FALLBACK)).toEqual({ on: 'frame', spot: FALLBACK });
    expect(landingOf({ on: 'board', x: 0.5, y: 0.5 }, null, FALLBACK)).toEqual({ on: 'frame', spot: FALLBACK });
  });
});

describe('pickSpot', () => {
  it('always lands on the board edge, away from the corners and never inside the board', () => {
    const random = seeded(7);
    for (const motion of ['throw', 'float', 'sticker'] satisfies ReactionMotion[]) {
      for (let i = 0; i < 200; i++) {
        const spot = pickSpot(motion, [], random);
        expect(['top', 'right', 'bottom', 'left']).toContain(spot.edge);
        expect(spot.along).toBeGreaterThanOrEqual(0.15);
        expect(spot.along).toBeLessThanOrEqual(0.88);
      }
    }
  });

  it('keeps rising emotes on the side edges, where they have room to float up', () => {
    const random = seeded(3);
    for (let i = 0; i < 200; i++) expect(['left', 'right']).toContain(pickSpot('float', [], random).edge);
  });

  it('moves away from reactions already showing', () => {
    const taken: Spot[] = [{ edge: 'left', along: 0.6 }];
    const random = seeded(11);
    let far = 0;
    for (let i = 0; i < 100; i++) {
      const spot = pickSpot('float', taken, random);
      if (spot.edge === 'right' || Math.abs(spot.along - 0.6) > 0.15) far += 1;
    }
    expect(far).toBeGreaterThan(90);
  });
});

describe('nameSide', () => {
  it("keeps the sender's name growing inward near the board's left and right edges", () => {
    // a5 and h5 as White sees them: a centered long name would run past the board there.
    expect(nameSide({ on: 'board', x: square(0, 4)[0], y: square(0, 4)[1] })).toBe('left');
    expect(nameSide({ on: 'board', x: square(7, 4)[0], y: square(7, 4)[1] })).toBe('right');
    expect(nameSide({ on: 'frame', spot: { edge: 'left', along: 0.5 } })).toBe('left');
    expect(nameSide({ on: 'frame', spot: { edge: 'right', along: 0.5 } })).toBe('right');
    expect(nameSide({ on: 'frame', spot: { edge: 'top', along: 0.15 } })).toBe('left');
    expect(nameSide({ on: 'frame', spot: { edge: 'bottom', along: 0.85 } })).toBe('right');
  });

  it('centers it in the middle of the board', () => {
    expect(nameSide({ on: 'board', x: square(3, 3)[0], y: square(3, 3)[1] })).toBeNull();
    expect(nameSide({ on: 'frame', spot: { edge: 'top', along: 0.5 } })).toBeNull();
  });
});
