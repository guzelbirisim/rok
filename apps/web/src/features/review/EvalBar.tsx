import type { Side } from '@chessdc/rules';
import { cn } from '@/lib/utils';
import { type Eval, formatEval, winPercent } from './analysis';

/** Vertical bar: White's share of the winning chances, White's part towards White's home rank. */
export function EvalBar({ ev, orientation, className }: { ev: Eval | undefined; orientation: Side; className?: string }) {
  const white = ev ? winPercent(ev) : 50;
  const whiteAhead = white >= 50;
  const label = ev ? formatEval(ev).replace(/^[+-]/, '') : '';
  // The number sits at the leading side's end of the bar.
  const labelAtBottom = whiteAhead === (orientation === 'white');
  return (
    <div
      role="img"
      aria-label={ev ? `Evaluation ${formatEval(ev)}` : 'Evaluation pending'}
      className={cn(
        'relative flex w-5 shrink-0 overflow-hidden rounded-full bg-[#2b2f45] shadow-[inset_0_0_0_2px_rgb(255_255_255/0.08)] sm:w-6',
        orientation === 'white' ? 'flex-col-reverse' : 'flex-col',
        className,
      )}
    >
      <div className="w-full bg-[#f4f1ff] transition-[height] duration-500 ease-out" style={{ height: `${white}%` }} />
      {ev && (
        <span
          className={cn(
            'absolute inset-x-0 text-center font-display text-[10px] leading-none font-bold sm:text-[11px]',
            labelAtBottom ? 'bottom-1.5' : 'top-1.5',
            whiteAhead ? 'text-[#2b2f45]' : 'text-white',
          )}
        >
          {label}
        </span>
      )}
    </div>
  );
}
