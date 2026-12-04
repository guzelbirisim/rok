import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** A row of chunky choice buttons (single or multiple). */
export function ToggleGroup({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return <ToggleGroupPrimitive.Root data-slot="toggle-group" className={cn('flex flex-wrap gap-x-2 gap-y-3', className)} {...props} />;
}

export function ToggleGroupItem({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      className={cn(
        'press-3d arcade-edge arcade-label inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] bg-secondary px-4 py-2 text-sm text-secondary-foreground outline-none [--press-depth:3px] [--press-edge:var(--secondary-edge)] focus-visible:ring-4 focus-visible:ring-ring/60 disabled:opacity-50 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:[--press-edge:var(--primary-edge)] [&_svg]:size-5',
        className,
      )}
      {...props}
    />
  );
}
