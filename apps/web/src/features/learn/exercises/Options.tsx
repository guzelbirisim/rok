import { useLingui } from '@lingui/react/macro';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type OptionState = 'idle' | 'right' | 'wrong' | 'answer' | 'off';

/** Answer buttons in a wrapping grid (never a sideways scroller). `answer` marks the right one after a miss. */
export function Options({
  options,
  states,
  onPick,
  columns = 2,
  label,
  className,
}: {
  options: readonly string[];
  states: readonly OptionState[];
  onPick: (index: number) => void;
  columns?: 1 | 2;
  label?: string;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <fieldset
      className={cn('m-0 grid min-w-0 gap-x-2 gap-y-3 border-0 p-0', columns === 2 ? 'grid-cols-2' : 'grid-cols-1', className)}
      aria-label={label ?? t`Answers`}
    >
      {options.map((text, i) => {
        const state = states[i] ?? 'idle';
        return (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed options of one question
            key={i}
            type="button"
            onClick={() => onPick(i)}
            disabled={state !== 'idle'}
            aria-pressed={state === 'right' || state === 'wrong'}
            // No uppercase: answers carry chess notation (Qxb7, Nf3), which uppercase would turn into QXB7, NF3.
            className={cn(
              'press-3d flex min-h-12 items-center gap-2 rounded-[14px] border-3 border-ink bg-card px-3 py-2 text-left text-sm font-extrabold leading-tight',
              state === 'idle' && 'hover:bg-surface-2',
              state === 'right' && 'bg-primary text-ink',
              state === 'answer' && 'bg-primary/30',
              state === 'wrong' && 'bg-pink/25 text-foreground',
              state === 'off' && 'opacity-60',
            )}
          >
            {state === 'right' && <Check className="size-4 shrink-0" aria-hidden />}
            {state === 'wrong' && <X className="size-4 shrink-0 text-pink" aria-hidden />}
            <span className="min-w-0 break-words">{text}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
