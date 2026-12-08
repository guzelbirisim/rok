import { TimerIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useServerStatus } from '@/stores/serverStatus';
import { clockLeft, formatClock } from './clock-format';

export interface ClockProps {
  /** Time left as of the latest server update. */
  ms: number;
  /** Counting down right now (it's this player's turn). */
  running?: boolean;
  /**
   * Device time (`Date.now()`) when `ms` was the time left, e.g. when the server's reading arrived.
   * A clock mounted later (a layout switch, picture-in-picture) then shows the time that has passed
   * since. Default: the moment the clock mounts or `ms` changes.
   */
  since?: number;
  /** Below this, the clock turns red and pulses. */
  lowMs?: number;
  /** False for someone else's clock: running, it's white, since lime only ever means the viewer's turn. */
  yours?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: 'h-8 min-w-16 px-2 text-lg rounded-[10px]',
  md: 'h-11 min-w-24 px-3 text-2xl rounded-[12px]',
  lg: 'h-14 min-w-32 px-4 text-4xl rounded-[12px]',
};

/**
 * Counts down locally between updates from `ms` as of `since` (default: when `ms` arrived here). While Rok restarts
 * for an update (`frozen`) the server gives the downtime back, so the clock holds still and carries on from there.
 */
function useCountdown(ms: number, running: boolean, since: number | undefined, frozen: boolean): number {
  const [anchor, setAnchor] = useState(() => ({ ms, running, since, frozen, left: ms, at: since ?? Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  if (anchor.ms !== ms || anchor.running !== running || anchor.since !== since) {
    const at = Date.now();
    setAnchor({ ms, running, since, frozen, left: ms, at: since ?? at });
    setNow(at);
  } else if (anchor.frozen !== frozen) {
    // Hold at the time shown now; on thawing, count on from the held time instead of the time that passed.
    const at = Date.now();
    setAnchor({ ...anchor, frozen, left: anchor.frozen ? anchor.left : clockLeft(anchor.left, running, anchor.at, at), at });
    setNow(at);
  }
  const ticking = running && !frozen;
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [ticking]);
  return frozen ? anchor.left : clockLeft(anchor.left, running, anchor.at, now);
}

/**
 * Chess clock: Bungee digits in an ink box; while running lime for the viewer's own clock and white for
 * anyone else's, red and pulsing when low. Shrinks to fit picture-in-picture.
 */
export function Clock({ ms, running = false, since, lowMs = 20_000, yours = true, size = 'md', className }: ClockProps) {
  const left = useCountdown(
    ms,
    running,
    since,
    useServerStatus((s) => s.updating),
  );
  const low = left < lowMs;
  const compact = useIsCompact();
  return (
    <span
      role="timer"
      aria-live="off"
      data-running={running || undefined}
      data-low={low || undefined}
      data-other={!yours || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-end gap-1.5 border-3 border-ink bg-ink font-display leading-none text-white tabular-nums transition-colors',
        'data-running:bg-primary data-running:text-primary-foreground data-other:not-data-low:data-running:bg-white data-other:not-data-low:data-running:text-ink',
        'data-low:text-destructive data-low:data-running:animate-low-time data-low:data-running:bg-destructive data-low:data-running:text-ink',
        compact ? 'h-7 min-w-0 rounded-lg border-2 px-1.5 text-base' : SIZES[size],
        className,
      )}
    >
      {running && !compact && <TimerIcon className="size-[0.7em] opacity-70" aria-hidden />}
      {formatClock(left)}
    </span>
  );
}
