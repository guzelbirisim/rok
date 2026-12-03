import type { ReactNode } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { cn } from '@/lib/utils';
import { Illustration } from './Illustration';
import { type Tint, tintStyle } from './tints';

export interface StatPillProps {
  value: ReactNode;
  label?: string;
  illustration?: IllustrationName;
  /** Lucide icon used when there's no illustration. */
  icon?: ReactNode;
  tint?: Tint;
  className?: string;
}

/** A number with a picture: streaks, ratings, wins. */
export function StatPill({ value, label, illustration, icon, tint = 'yellow', className }: StatPillProps) {
  return (
    <span
      style={tintStyle(tint)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[12px] border-3 border-ink bg-card py-1 pr-3 pl-1.5 shadow-[0_3px_0_var(--ink)] [&_svg]:size-5 [&_svg]:text-(--tint)',
        !illustration && !icon && 'pl-3',
        className,
      )}
    >
      {illustration ? <Illustration name={illustration} className="size-6" /> : icon}
      <span className="font-display text-lg leading-none text-(--tint) tabular-nums">{value}</span>
      {label && <span className="arcade-label text-xs text-muted-foreground">{label}</span>}
    </span>
  );
}
