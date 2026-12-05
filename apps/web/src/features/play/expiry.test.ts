import { describe, expect, it } from 'vitest';
import { challengeTimeLeft } from './expiry';

const challenge = { createdAt: 1_000, expiresAt: 121_000 };

describe('challengeTimeLeft', () => {
  it('counts down from the whole time to zero, rounding seconds up', () => {
    expect(challengeTimeLeft(challenge, 1_000)).toEqual({ seconds: 120, fraction: 1 });
    expect(challengeTimeLeft(challenge, 61_000)).toEqual({ seconds: 60, fraction: 0.5 });
    expect(challengeTimeLeft(challenge, 120_001)).toEqual({ seconds: 1, fraction: 999 / 120_000 });
    expect(challengeTimeLeft(challenge, 121_000)).toEqual({ seconds: 0, fraction: 0 });
  });

  it('stays within bounds when this device clock is ahead or behind the server', () => {
    expect(challengeTimeLeft(challenge, 500_000)).toEqual({ seconds: 0, fraction: 0 });
    expect(challengeTimeLeft(challenge, 0)).toEqual({ seconds: 120, fraction: 1 });
  });
});
