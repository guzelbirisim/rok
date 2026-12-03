import { TimerIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { formatClock } from './clock-format';

export interface ClockProps {
  /** Time left as of the latest server update. */
  ms: number;
  /** Counting down right now (it's this player's turn). */
  running?: boolean;
  /** Below this, the clock turns red and pulses. */
  lowMs?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: 'h-8 min-w-16 px-2 text-lg rounded-xl',
  md: 'h-11 min-w-24 px-3 text-2xl rounded-2xl',
  lg: 'h-14 min-w-32 px-4 text-4xl rounded-2xl',
};

/** Counts down locally between updates, restarting from `ms` whenever it changes. */
function useCountdown(ms: number, running: boolean): number {
  const [anchor, setAnchor] = useState(() => ({ ms, running, at: Date.now() }));
  const [now, setNow] = useState(anchor.at);
  if (anchor.ms !== ms || anchor.running !== running) {
    const at = Date.now();
    setAnchor({ ms, running, at });
    setNow(at);
  }
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running]);
  return running ? Math.max(0, anchor.ms - (now - anchor.at)) : ms;
}

/** Chess clock with big Fredoka digits; pulses red when time is low. Shrinks to fit picture-in-picture. */
export function Clock({ ms, running = false, lowMs = 20_000, size = 'md', className }: ClockProps) {
  const left = useCountdown(ms, running);
  const low = left < lowMs;
  const compact = useIsCompact();
  return (
    <span
      role="timer"
      aria-live="off"
      data-running={running || undefined}
      data-low={low || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-end gap-1.5 bg-muted font-display font-semibold text-muted-foreground tabular-nums shadow-[inset_0_-3px_0_rgb(0_0_0/0.25)] transition-colors',
        'data-running:bg-foreground data-running:text-background',
        'data-low:text-destructive data-low:data-running:animate-low-time data-low:data-running:bg-destructive data-low:data-running:text-white',
        compact ? 'h-7 min-w-0 rounded-lg px-1.5 text-base' : SIZES[size],
        className,
      )}
    >
      {running && !compact && <TimerIcon className="size-[0.7em] opacity-70" aria-hidden />}
      {formatClock(left)}
    </span>
  );
}
