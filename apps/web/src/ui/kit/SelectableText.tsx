import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * Text to copy by hand, shown where a Copy button can't work (`useCanCopy()` is false):
 * one tap or click selects all of it.
 */
export function SelectableText({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      translate="no"
      className={cn(
        'min-w-0 rounded-[10px] border-2 border-ink bg-ink px-2.5 py-1 text-sm font-semibold break-all whitespace-pre-wrap text-foreground select-all',
        className,
      )}
      {...props}
    />
  );
}
