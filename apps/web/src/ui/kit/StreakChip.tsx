import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Flame } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface StreakChipProps {
  /** Days in a row. 0 shows a grey flame. */
  count: number;
  /** Bump the flame and drop the number in, for the moment the streak grows. */
  bump?: boolean;
  className?: string;
}

/** Flame plus "xN": the daily streak. Grey at 0. */
export function StreakChip({ count, bump = false, className }: StreakChipProps) {
  const { t } = useLingui();
  const lit = count > 0;
  return (
    <span
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1 rounded-[12px] border-3 border-ink bg-card pr-2.5 pl-1.5 shadow-[0_3px_0_var(--ink)]',
        className,
      )}
    >
      <Flame
        aria-hidden
        className={cn('size-5', lit ? 'fill-warning text-star' : 'fill-surface-3 text-muted-foreground', bump && 'animate-streak-bump')}
      />
      <span className="sr-only">{t`${plural(count, { one: '# day streak', other: '# day streak' })}`}</span>
      <span
        key={bump ? count : undefined}
        aria-hidden
        className={cn(
          'font-sans text-base leading-none font-black tabular-nums',
          lit ? 'text-warning' : 'text-muted-foreground',
          bump && 'animate-[streak-drop_300ms_ease-out_100ms_both] motion-reduce:animate-[fade-in_150ms_ease-out_both]',
        )}
      >
        x{count}
      </span>
    </span>
  );
}
