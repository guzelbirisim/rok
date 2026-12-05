import { Trans } from '@lingui/react/macro';
import { ChevronDown } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Answer feedback that fits a phone: one short line, with the details behind a "Why?" toggle, so the board and
 * the Next button keep their room. Wide screens show only the details, as before.
 */
export function PhoneFeedback({ short, label, children }: { short: ReactNode; label?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex items-center gap-2 lg:hidden">
        <span className="min-w-0 flex-1 text-sm font-extrabold leading-tight">{short}</span>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="press-3d flex shrink-0 items-center gap-1 rounded-full border-2 border-ink bg-surface-2 px-2.5 py-1 text-xs font-extrabold"
        >
          {label ?? <Trans>Why?</Trans>} <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </div>
      <div className={cn('flex flex-col gap-2', open ? 'max-lg:pt-2' : 'max-lg:hidden')}>{children}</div>
    </>
  );
}

/** The Next button's row. On phones it sticks to the bottom of the window, so it stays reachable even when a long answer opens. */
export function ActionRow({ children }: { children: ReactNode }) {
  return <div className="max-lg:sticky max-lg:bottom-2 max-lg:z-10">{children}</div>;
}
