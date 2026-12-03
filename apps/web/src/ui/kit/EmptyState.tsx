import type { ReactNode } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { cn } from '@/lib/utils';
import { Illustration } from './Illustration';

export interface EmptyStateProps {
  illustration?: IllustrationName;
  title: string;
  description?: ReactNode;
  /** Usually one Button. */
  action?: ReactNode;
  className?: string;
}

/** Friendly placeholder for empty lists, errors and missing pages. */
export function EmptyState({ illustration = 'sleeping', title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-4 py-8 text-center', className)}>
      <Illustration name={illustration} float className="size-24" />
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      {description && <p className="max-w-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
