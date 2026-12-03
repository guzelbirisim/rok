import type { ComponentProps, CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { TINTS, type Tint } from './tints';

export interface ChipProps extends ComponentProps<'span'> {
  /** Fill color. Without a tint the chip is ink with muted text. */
  tint?: Tint | 'primary' | 'accent' | 'star' | 'pink' | 'warning' | 'danger';
}

const NAMED = {
  primary: 'var(--primary)',
  accent: 'var(--accent)',
  star: 'var(--star)',
  pink: 'var(--pink)',
  warning: 'var(--warning)',
  danger: 'var(--destructive)',
} as const;

/** Small uppercase label pill ("Quest #209", "Live", "2v2"). Tinted chips use ink text for contrast. */
export function Chip({ tint, className, style, ...props }: ChipProps) {
  const color = tint ? (tint in NAMED ? NAMED[tint as keyof typeof NAMED] : TINTS[tint as Tint]) : undefined;
  return (
    <span
      data-slot="chip"
      className={cn(
        'arcade-label inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] [&_svg]:size-3.5',
        color ? 'bg-(--chip) text-ink' : 'bg-ink text-muted-foreground',
        className,
      )}
      style={color ? ({ '--chip': color, ...style } as CSSProperties) : style}
      {...props}
    />
  );
}
