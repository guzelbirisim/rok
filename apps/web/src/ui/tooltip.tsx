import { Tooltip as TooltipPrimitive } from 'radix-ui';
import type { ComponentProps, ReactElement } from 'react';
import { cn } from '@/lib/utils';

/**
 * Each tooltip brings its own provider (as current shadcn does), so the app needs no global one and
 * screens without tooltips never load Radix Tooltip.
 */
export function Tooltip({ delayDuration = 250, ...props }: ComponentProps<typeof TooltipPrimitive.Root>) {
  return (
    <TooltipPrimitive.Provider delayDuration={delayDuration}>
      <TooltipPrimitive.Root {...props} />
    </TooltipPrimitive.Provider>
  );
}
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({ className, sideOffset = 6, children, ...props }: ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          'fade-in-0 zoom-in-95 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 z-50 animate-in rounded-[10px] border-3 border-ink bg-foreground px-3 py-1.5 text-sm font-bold text-ink shadow-[0_4px_0_var(--ink)] data-[state=closed]:animate-out',
          className,
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="fill-ink" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

/** Shorthand: wraps one element with a text tooltip. */
export function Tip({ label, children, side }: { label: string; children: ReactElement; side?: 'top' | 'right' | 'bottom' | 'left' }) {
  return (
    <Tooltip>
      <TooltipTrigger
        asChild
        // Keyboard focus shows the tip; focus handed back after a tap (a menu or dialog closing) doesn't,
        // or the tip would stay up on phones with nothing to hover away from. Radix skips its handler once prevented.
        onFocus={(e) => {
          if (!e.currentTarget.matches(':focus-visible')) e.preventDefault();
        }}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}
