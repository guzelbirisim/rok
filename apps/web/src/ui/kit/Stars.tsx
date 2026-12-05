import { useLingui } from '@lingui/react';
import { cn } from '@/lib/utils';
import { MAX_STARS, starsLabel } from './star-label';

export interface StarsProps {
  /** Stars earned, 0 to `max`. */
  value: number;
  max?: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Pop each earned star in, 120ms apart (a short fade with reduced motion). */
  animate?: boolean;
  className?: string;
}

const SIZES = { sm: 'size-4', md: 'size-6', lg: 'size-10', xl: 'size-16' };

/** 0 to 3 chunky stars with an accessible label ("2 of 3 stars"). Unearned stars are dark outlines. */
export function Stars({ value, max = MAX_STARS, size = 'md', animate = false, className }: StarsProps) {
  const { i18n } = useLingui();
  const label = i18n._(starsLabel(value, max));
  return (
    <span role="img" aria-label={label} className={cn('inline-flex items-center gap-0.5', className)}>
      {Array.from({ length: max }, (_, i) => {
        const on = i < value;
        return (
          <svg
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length row, stars never reorder
            key={i}
            viewBox="0 0 24 24"
            aria-hidden
            className={cn(SIZES[size], 'shrink-0', on && animate && 'animate-star-pop')}
            style={on && animate ? { animationDelay: `${i * 120}ms` } : undefined}
          >
            <path
              d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"
              fill={on ? 'var(--star)' : 'var(--surface-2)'}
              stroke="var(--ink)"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
    </span>
  );
}
