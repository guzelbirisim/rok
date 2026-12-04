import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** One setting in a mode's setup form: a small label (and "?") beside its choices, stacked on phones. */
export function SetupRow({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4', className)}>
      <span className="arcade-label flex shrink-0 items-center gap-1 text-xs text-muted-foreground sm:w-20">
        {label}
        {hint}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Setup choices: white when picked, like the canvas clock chips. */
export const SETUP_CHOICE =
  'min-h-10 px-3 data-[state=on]:bg-white data-[state=on]:text-ink data-[state=on]:[--press-edge:var(--muted-foreground)]';
