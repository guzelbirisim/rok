import { msg } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { RadioIcon } from 'lucide-react';
import { createContext, type ReactNode, use } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';

export function BackToLive({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <Button variant="accent" className="h-auto min-h-10 min-w-0 whitespace-normal px-3 py-2 text-sm" onClick={onClick}>
      <RadioIcon /> {active ? <Trans>Back to live</Trans> : <Trans>Back to the end</Trans>}
    </Button>
  );
}

/** A tall game button (Draw, Undo, Resign): icon over a short label, sharing the row's width equally; a long label wraps. */
export const ACTION_BUTTON =
  'h-auto min-h-14 min-w-0 flex-1 flex-col gap-1 whitespace-normal px-1 py-1 text-center text-[11px] leading-[1.1] [&_svg]:size-5';

/** Resign stands out from the other game buttons without being a red call to action. */
export const RESIGN_BUTTON = cn(ACTION_BUTTON, 'text-warning');

/** Why the game buttons rest while a clock ran out and the winners decide (see FlagOverlay). Render with `t(PAUSED_LABEL)`. */
export const PAUSED_LABEL = msg`Paused: waiting for the answer about the clock`;

const ActionsLayout = createContext<'row' | 'column'>('row');

/** Wide screens with the clocks by the board: the game buttons sit in the left column, two to a row. */
export function ActionsColumn({ children }: { children: ReactNode }) {
  return <ActionsLayout value="column">{children}</ActionsLayout>;
}

/** The game buttons: one row under the board (phones, right column), or a grid in the left column (`ActionsColumn`). */
export function ActionRow({ children, className }: { children: ReactNode; className?: string }) {
  const layout = use(ActionsLayout);
  return (
    <div
      className={cn(
        layout === 'column' ? 'grid w-full grid-cols-2 gap-x-2 gap-y-3 pb-1' : 'flex w-full items-stretch gap-2 pb-1',
        className,
      )}
    >
      {children}
    </div>
  );
}
