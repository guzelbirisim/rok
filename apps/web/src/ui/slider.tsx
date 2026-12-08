import { Slider as SliderPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** One-thumb slider: an ink-outlined track with a lime fill and a chunky white thumb. `label` names it for screen readers. */
export function Slider({ className, label, ...props }: ComponentProps<typeof SliderPrimitive.Root> & { label: string }) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn(
        'relative flex h-8 w-full touch-none items-center select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-3.5 grow overflow-hidden rounded-full border-3 border-ink bg-muted">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={label}
        className="block size-7 rounded-full border-3 border-ink bg-white shadow-[0_3px_0_var(--ink)] outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-95"
      />
    </SliderPrimitive.Root>
  );
}
