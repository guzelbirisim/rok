import type { ReactNode } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { cn } from '@/lib/utils';
import { Illustration } from './Illustration';

export interface SectionHeaderProps {
  title: string;
  illustration?: IllustrationName;
  /** Right-aligned slot, e.g. a "See all" link button. */
  action?: ReactNode;
  className?: string;
}

export function SectionHeader({ title, illustration, action, className }: SectionHeaderProps) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      {illustration && <Illustration name={illustration} className="size-7" />}
      <h2 className="font-display text-xl font-semibold tracking-wide">{title}</h2>
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}
