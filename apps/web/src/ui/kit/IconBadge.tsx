import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { type Tint, tintStyle } from './tints';

export interface IconBadgeProps {
  /** A lucide icon element, e.g. `<Flame />`. */
  icon: ReactNode;
  tint?: Tint;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: 'size-8 rounded-xl [&_svg]:size-4',
  md: 'size-11 rounded-2xl [&_svg]:size-5.5',
  lg: 'size-14 rounded-2xl [&_svg]:size-7',
};

/** A lucide icon on a tinted rounded square with a 3D edge. */
export function IconBadge({ icon, tint = 'grape', size = 'md', className }: IconBadgeProps) {
  return (
    <span
      style={tintStyle(tint)}
      className={cn(
        'inline-grid shrink-0 place-items-center bg-(--tint) text-white shadow-[0_3px_0_color-mix(in_oklab,var(--tint)_60%,black)] [&_svg]:drop-shadow-[0_1px_0_rgb(0_0_0/0.25)]',
        SIZES[size],
        className,
      )}
    >
      {icon}
    </span>
  );
}
