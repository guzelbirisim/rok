import { TimerIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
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
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: 'h-8 min-w-16 px-2 text-lg rounded-[10px]',
  md: 'h-11 min-w-24 px-3 text-2xl rounded-[12px]',
  lg: 'h-14 min-w-32 px-4 text-4xl rounded-[12px]',
};

/** Counts down locally between updates from `ms` as of `since` (default: when `ms` arrived here). */
function useCountdown(ms: number, running: boolean, since: number | undefined): number {
  const [anchor, setAnchor] = useState(() => ({ ms, running, since, at: since ?? Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  if (anchor.ms !== ms || anchor.running !== running || anchor.since !== since) {
    const at = Date.now();
    setAnchor({ ms, running, since, at: since ?? at });
    setNow(at);
  }
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running]);
  return clockLeft(ms, running, anchor.at, now);
}

/** Chess clock: Bungee digits in an ink box, lime while running, red and pulsing when low. Shrinks to fit picture-in-picture. */
export function Clock({ ms, running = false, since, lowMs = 20_000, size = 'md', className }: ClockProps) {
  const left = useCountdown(ms, running, since);
  const low = left < lowMs;
  const compact = useIsCompact();
  return (
    <span
      role="timer"
      aria-live="off"
      data-running={running || undefined}
      data-low={low || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-end gap-1.5 border-3 border-ink bg-ink font-display leading-none text-white tabular-nums transition-colors',
        'data-running:bg-primary data-running:text-primary-foreground',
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
