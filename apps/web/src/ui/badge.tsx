import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 arcade-label text-[11px] [&_svg]:size-3.5',
  {
    variants: {
      variant: {
        default: 'bg-ink text-muted-foreground',
        primary: 'bg-primary text-primary-foreground',
        accent: 'bg-accent text-accent-foreground',
        danger: 'bg-destructive text-destructive-foreground',
        warning: 'bg-warning text-warning-foreground',
        outline: 'border-2 border-ink text-muted-foreground',
        /** Tinted with the nearest `--tint` color, e.g. `[--tint:var(--mode-daily)]`. */
        tint: 'bg-[color-mix(in_oklab,var(--tint,var(--accent))_22%,transparent)] text-[color-mix(in_oklab,var(--tint,var(--accent))_55%,white)]',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps extends ComponentProps<'span'>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}
