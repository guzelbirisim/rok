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
        'inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--tint)_18%,var(--card))] py-1 pr-3 pl-1.5 ring-1 ring-[color-mix(in_oklab,var(--tint)_40%,transparent)] [&_svg]:size-5 [&_svg]:text-(--tint)',
        !illustration && !icon && 'pl-3',
        className,
      )}
    >
      {illustration ? <Illustration name={illustration} className="size-6" /> : icon}
      <span className="font-display text-lg leading-none font-semibold tabular-nums">{value}</span>
      {label && <span className="text-sm font-semibold text-muted-foreground">{label}</span>}
    </span>
  );
}
