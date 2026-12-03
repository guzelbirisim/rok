import { cn } from '@/lib/utils';
import { formatCountdown } from './daily';
import { useNow } from './useNow';

/** "New one in 5h 12m", ticking down to `at`: the next challenge's absolute start (ms). */
export function NextIn({ at, className }: { at: number; className?: string }) {
  const now = useNow();
  return (
    <span className={cn('text-sm font-semibold text-muted-foreground', className)}>
      New one in <span className="font-display text-foreground tabular-nums">{formatCountdown(at - now)}</span>
    </span>
  );
}
