import type { ComponentProps } from 'react';
import { type IllustrationName, illustrations } from '@/assets/illustrations';
import { cn } from '@/lib/utils';

export interface IllustrationProps extends Omit<ComponentProps<'img'>, 'src'> {
  name: IllustrationName;
  /** Gentle bobbing animation (off for reduced motion). */
  float?: boolean;
}

/** A bundled 3D emoji illustration. Decorative by default (empty alt). */
export function Illustration({ name, float, className, alt = '', ...props }: IllustrationProps) {
  return (
    <img
      src={illustrations[name]}
      alt={alt}
      draggable={false}
      className={cn('size-12 select-none object-contain drop-shadow-[0_6px_8px_rgb(0_0_0/0.35)]', float && 'animate-float', className)}
      {...props}
    />
  );
}
