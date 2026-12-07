import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'press-3d arcade-edge arcade-label relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap outline-none focus-visible:ring-4 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground [--press-edge:var(--primary-edge)]',
        secondary: 'bg-secondary text-secondary-foreground [--press-edge:var(--secondary-edge)]',
        /** Outlined, no edge: for low-key actions next to a primary one. */
        quiet:
          'bg-transparent text-muted-foreground shadow-none! [--press-ink:0] hover:bg-white/6 hover:text-foreground active:translate-y-0!',
        accent: 'bg-accent text-accent-foreground [--press-edge:var(--accent-edge)]',
        danger: 'bg-destructive text-destructive-foreground [--press-edge:var(--destructive-edge)]',
        warning: 'bg-warning text-warning-foreground [--press-edge:var(--warning-edge)]',
        discord: 'bg-[#5865f2] text-white [--press-edge:#3c45a5]',
        ghost: 'border-transparent! bg-transparent text-foreground shadow-none! hover:bg-white/8 active:translate-y-0!',
      },
      size: {
        sm: 'h-9 rounded-[11px] px-3 text-xs [--press-depth:3px] [&_svg]:size-4',
        md: 'h-11 rounded-[14px] px-5 text-sm [--press-depth:4px] [&_svg]:size-5',
        lg: 'min-h-14 whitespace-normal rounded-2xl px-7 py-2 text-balance text-center font-display text-xl leading-tight font-normal normal-case tracking-normal [--press-depth:6px] [&_svg]:size-6',
        icon: 'size-11 rounded-[14px] [--press-depth:4px] [&_svg]:size-5',
        'icon-sm': 'size-9 rounded-xl [--press-depth:3px] [&_svg]:size-4',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  /** Render the child element (e.g. a router Link) with button styles. */
  asChild?: boolean;
}

/** Chunky Arcade button: ink outline, solid bottom edge, sinks when pressed. */
export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? 'button')}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
