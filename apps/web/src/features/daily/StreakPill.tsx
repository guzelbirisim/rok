import { InfoHint } from '@/ui/kit';
import { StatPill } from '@/ui/kit/StatPill';

/** The day streak with a "?" that says what it counts. */
export function StreakPill({ streak }: { streak: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <StatPill illustration="fire" value={streak} label="day streak" tint="orange" />
      <InfoHint title="Day streak">Days in a row you won the daily. A loss or a missed day starts it again from zero.</InfoHint>
    </span>
  );
}
