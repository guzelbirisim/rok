import { describe, expect, it } from 'vitest';
import { type FlightEnds, type FlightPose, flightPose } from './flightPath';

const toRail: FlightEnds = { dx: 200, dy: -300, scale: 0.4, tilt: 6, inward: false };

function expectPose(pose: FlightPose, expected: FlightPose) {
  for (const key of ['x', 'y', 'scale', 'rotate'] as const) expect(pose[key]).toBeCloseTo(expected[key]);
}

describe('flightPose', () => {
  it('leaves the square as it is and lands on the rail piece at its size and tilt', () => {
    expectPose(flightPose(0, toRail), { x: 0, y: 0, scale: 1, rotate: 0 });
    expectPose(flightPose(1, toRail), { x: 200, y: -300, scale: 0.4, rotate: 6 });
  });

  it('lifts the piece above the straight line halfway, a bit bigger as if picked up', () => {
    const mid = flightPose(0.5, toRail);
    expect(mid.y).toBeLessThan(-150);
    expect(mid.scale).toBeGreaterThan(1 + (0.4 - 1) * 0.5);
  });

  it('plays a piece won back from the rail the other way round', () => {
    const back = { ...toRail, inward: true };
    expectPose(flightPose(0, back), { x: 200, y: -300, scale: 0.4, rotate: 6 });
    expectPose(flightPose(1, back), { x: 0, y: 0, scale: 1, rotate: 0 });
  });
});
