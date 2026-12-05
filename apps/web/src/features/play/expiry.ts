import type { ChallengeView } from '@rok/shared';

/** What's left of a challenge's time at `now`: whole seconds (rounded up) and the fraction from 1 down to 0. */
export function challengeTimeLeft(challenge: Pick<ChallengeView, 'createdAt' | 'expiresAt'>, now: number) {
  const total = challenge.expiresAt - challenge.createdAt;
  const left = Math.min(total, Math.max(0, challenge.expiresAt - now));
  return { seconds: Math.ceil(left / 1000), fraction: total > 0 ? left / total : 0 };
}
