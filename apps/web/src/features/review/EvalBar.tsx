import { useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import { type Eval, formatEval, winPercent } from '@rok/rules';
import { cn } from '@/lib/utils';

/** Vertical bar: White's share of the winning chances, White's part towards White's home rank. */
export function EvalBar({ ev, orientation, className }: { ev: Eval | undefined; orientation: Side; className?: string }) {
  const { t } = useLingui();
  const white = ev ? winPercent(ev) : 50;
  const value = ev ? formatEval(ev) : '';
  const whiteAhead = white >= 50;
  const label = ev ? formatEval(ev).replace(/^[+-]/, '') : '';
  // The number sits at the leading side's end of the bar.
  const labelAtBottom = whiteAhead === (orientation === 'white');
  return (
    <div
      role="img"
      aria-label={ev ? t`Evaluation ${value}` : t`Evaluation pending`}
      className={cn(
        'relative flex w-6 shrink-0 overflow-hidden rounded-[10px] border-[3px] border-ink bg-card shadow-[0_4px_0_var(--ink)] sm:w-7',
        orientation === 'white' ? 'flex-col-reverse' : 'flex-col',
        className,
      )}
    >
      <div className="w-full bg-[#f1ecff] transition-[height] duration-500 ease-out" style={{ height: `${white}%` }} />
      {ev && (
        <span
          className={cn(
            'absolute inset-x-0 text-center text-[9px] leading-none font-black sm:text-[10px]',
            labelAtBottom ? 'bottom-1.5' : 'top-1.5',
            whiteAhead ? 'text-ink' : 'text-white',
          )}
        >
          {label}
        </span>
      )}
    </div>
  );
}
