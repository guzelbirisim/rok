import type { ComponentProps, CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { TINTS, type Tint } from './tints';

export interface PanelProps extends ComponentProps<'div'> {
  /** Colored ring and soft glow around the panel, e.g. the current player or the active quest. */
  glow?: Tint | 'primary';
}

/** The Arcade card: panel color, 3px ink border, 18px radius and a solid ink bottom edge. */
export function Panel({ glow, className, style, ...props }: PanelProps) {
  const color = glow === 'primary' ? 'var(--primary)' : glow ? TINTS[glow] : undefined;
  return (
    <div
      data-slot="panel"
      className={cn(
        'arcade-panel',
        color && 'shadow-[0_6px_0_var(--ink),0_0_0_3px_var(--glow),0_0_30px_color-mix(in_oklab,var(--glow)_25%,transparent)]',
        className,
      )}
      style={color ? ({ '--glow': color, ...style } as CSSProperties) : style}
      {...props}
    />
  );
}
