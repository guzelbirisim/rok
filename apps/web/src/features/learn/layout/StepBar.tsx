import { useLingui } from '@lingui/react/macro';
import { cn } from '@/lib/utils';

/** One segment per lesson step: done steps lime, the current one cyan. */
export function StepBar({ steps, current, className }: { steps: number; current: number; className?: string }) {
  const { t } = useLingui();
  return (
    <div
      role="progressbar"
      aria-label={t`Steps`}
      aria-valuemin={0}
      aria-valuemax={steps}
      aria-valuenow={current}
      className={cn('flex gap-1.5', className)}
    >
      {Array.from({ length: steps }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length row
          key={i}
          className={cn(
            'h-3 flex-1 rounded-[5px] border-2 border-ink',
            i < current ? 'bg-primary' : i === current ? 'bg-accent' : 'bg-surface-2',
          )}
        />
      ))}
    </div>
  );
}
