import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'press-3d relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-display font-semibold tracking-wide outline-none focus-visible:ring-4 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground [--press-edge:var(--primary-edge)] [text-shadow:0_1px_0_rgb(0_0_0/0.25)]',
        secondary: 'bg-secondary text-secondary-foreground [--press-edge:var(--secondary-edge)]',
        accent: 'bg-accent text-accent-foreground [--press-edge:var(--accent-edge)] [text-shadow:0_1px_0_rgb(0_0_0/0.25)]',
        danger: 'bg-destructive text-destructive-foreground [--press-edge:var(--destructive-edge)]',
        warning: 'bg-warning text-warning-foreground [--press-edge:var(--warning-edge)]',
        discord: 'bg-[#5865f2] text-white [--press-edge:#3c45a5] [text-shadow:0_1px_0_rgb(0_0_0/0.25)]',
        ghost: 'bg-transparent text-foreground shadow-none! hover:bg-white/8 active:translate-y-0!',
      },
      size: {
        sm: 'h-9 rounded-xl px-3 text-sm [--press-depth:3px] [&_svg]:size-4',
        md: 'h-11 rounded-2xl px-5 text-base [&_svg]:size-5',
        lg: 'h-14 rounded-2xl px-7 text-lg [--press-depth:5px] [&_svg]:size-6',
        icon: 'size-11 rounded-2xl [&_svg]:size-5',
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

/** Chunky 3D button that sinks when pressed. */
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
