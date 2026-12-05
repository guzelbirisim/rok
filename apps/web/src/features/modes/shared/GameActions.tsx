import { msg } from '@lingui/core/macro';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** A tall game button (Draw, Undo, Resign): icon over a short label, sharing the row's width equally. */
export const ACTION_BUTTON = 'h-14 min-w-0 flex-1 flex-col gap-1 px-1.5 text-[11px] [&_svg]:size-5';

/** Resign stands out from the other game buttons without being a red call to action. */
export const RESIGN_BUTTON = cn(ACTION_BUTTON, 'text-warning');

/** Why the game buttons rest while a clock ran out and the winners decide (see FlagOverlay). Render with `t(PAUSED_LABEL)`. */
export const PAUSED_LABEL = msg`Paused: waiting for the answer about the clock`;

/** The row of game buttons under the board (phones) or at the bottom of the right column (wide screens). */
export function ActionRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex w-full items-stretch gap-2 pb-1', className)}>{children}</div>;
}

/** A question for the player in place of the buttons: "Accept a draw?" with Yes and No. */
export function OfferBar({ icon, children, actions }: { icon: ReactNode; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="fade-in-0 zoom-in-95 flex h-14 w-full min-w-0 animate-in items-center gap-2 rounded-[14px] border-3 border-ink bg-card py-1 pr-1.5 pl-3 shadow-[0_4px_0_var(--ink)] [&>svg]:size-5 [&>svg]:shrink-0">
      {icon}
      <span className="arcade-label line-clamp-2 min-w-0 flex-1 text-sm">{children}</span>
      {actions}
    </div>
  );
}
