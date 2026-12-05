import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { ChallengeView } from '@rok/shared';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { challengeTimeLeft } from './expiry';

const R = 15;
const CIRCUMFERENCE = 2 * Math.PI * R;

/** A small ring that empties as a challenge runs out of time, with the seconds left inside. */
export function ExpiryRing({ challenge, className }: { challenge: Pick<ChallengeView, 'createdAt' | 'expiresAt'>; className?: string }) {
  const { t } = useLingui();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const { seconds, fraction } = challengeTimeLeft(challenge, now);
  const minutes = Math.ceil(seconds / 60);
  const label = seconds >= 60 ? t`${minutes}m` : `${seconds}`;

  return (
    <span
      role="timer"
      aria-label={t`Expires in ${plural(seconds, { one: '# second', other: '# seconds' })}`}
      className={cn('relative grid size-8 shrink-0 place-items-center', className)}
    >
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r={R} fill="none" strokeWidth="4" className="stroke-ink/15" />
        <circle
          cx="18"
          cy="18"
          r={R}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
          className={cn(
            'transition-[stroke-dashoffset] duration-1000 ease-linear',
            seconds <= 15 ? 'stroke-destructive' : 'stroke-(--tint,var(--accent))',
          )}
        />
      </svg>
      <span className="text-[10px] font-extrabold tabular-nums" aria-hidden>
        {label}
      </span>
    </span>
  );
}
