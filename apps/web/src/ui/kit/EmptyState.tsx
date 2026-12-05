import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { renderText, type Text } from '@/lib/i18n/text';
import { cn } from '@/lib/utils';
import { Illustration } from './Illustration';

export interface EmptyStateProps {
  illustration?: IllustrationName;
  title: Text;
  description?: Text;
  /** Usually one Button. */
  action?: ReactNode;
  className?: string;
}

/** Friendly placeholder for empty lists, errors and missing pages. */
export function EmptyState({ illustration = 'sleeping', title, description, action, className }: EmptyStateProps) {
  const { i18n } = useLingui();
  return (
    <div className={cn('flex flex-col items-center gap-3 px-4 py-8 text-center', className)}>
      <Illustration name={illustration} float className="size-24" />
      <h2 className="arcade-title text-2xl">{renderText(i18n, title)}</h2>
      {description && <p className="max-w-sm text-muted-foreground">{renderText(i18n, description)}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
