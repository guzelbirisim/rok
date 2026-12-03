import { cn } from '@/lib/utils';
import { TINTS, type Tint } from './tints';

export interface MeterProps {
  /** Current amount, 0 to `max`. */
  value: number;
  max?: number;
  /** Fill color: a tint or a token name. Default lime. */
  tint?: Tint | 'primary' | 'pink' | 'star' | 'warning' | 'danger';
  /** Accessible name, e.g. "Bot health" or "Moves left". */
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}

const NAMED = {
  primary: 'var(--primary)',
  pink: 'var(--pink)',
  star: 'var(--star)',
  warning: 'var(--warning)',
  danger: 'var(--destructive)',
} as const;

const SIZES = { sm: 'h-3 rounded-[6px] p-0.5', md: 'h-[18px] rounded-[9px] p-[3px]' };

/** The rounded Arcade bar: bot health, move budget and progress. An ink track with a chunky fill. */
export function Meter({ value, max = 100, tint = 'primary', label, size = 'md', className }: MeterProps) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const color = tint in NAMED ? NAMED[tint as keyof typeof NAMED] : TINTS[tint as Tint];
  return (
    // biome-ignore lint/a11y/useSemanticElements: a native <meter> cannot be styled as the chunky Arcade bar
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn('block w-full bg-ink', SIZES[size], className)}
    >
      <span
        className="block h-full rounded-[inherit] shadow-[inset_0_-3px_0_rgb(0_0_0/0.25)] transition-[width] duration-500 ease-out"
        style={{ width: `${pct}%`, background: color }}
      />
    </span>
  );
}
