import { Trans, useLingui } from '@lingui/react/macro';
import type { UnitProgressView } from '@rok/shared';
import type { CSSProperties } from 'react';
import { usePieces } from '@/boards/pieces';
import { cn } from '@/lib/utils';
import { Chip } from '@/ui/kit/Chip';
import { Stars } from '@/ui/kit/Stars';

const LOOK = {
  done: 'bg-primary shadow-[0_8px_0_var(--ink)]',
  current:
    'bg-accent shadow-[0_8px_0_var(--ink),0_0_0_6px_color-mix(in_oklab,var(--accent)_30%,transparent),0_0_40px_color-mix(in_oklab,var(--accent)_45%,transparent)]',
  open: 'bg-surface-2 shadow-[0_8px_0_var(--ink)]',
} as const;

/**
 * One unit on the school path: the button (piece art) plus its name and stars or "3 of 6". Every unit opens;
 * the recommended one glows and says "Start here" so beginners know where to begin.
 */
export function UnitNode({
  unit,
  onOpen,
  className,
  style,
  labelSide = 'below',
}: {
  unit: UnitProgressView;
  onOpen: (unit: UnitProgressView) => void;
  className?: string;
  style?: CSSProperties;
  /** Under the node on the map, beside it on the phone path. */
  labelSide?: 'below' | 'right';
}) {
  const { t } = useLingui();
  const pieces = usePieces();
  const { title, done, total } = unit;
  const current = unit.state === 'current';
  return (
    // On the map the label is at most the gap between two nodes (15.5% of the map), so long Turkish names wrap
    // instead of running under the next node or off the map's right edge on tablets.
    <div
      className={cn('flex gap-2', labelSide === 'below' ? 'w-[min(10rem,15.5%)] flex-col items-start' : 'items-center gap-4', className)}
      style={style}
    >
      <button
        type="button"
        aria-label={current ? t`${title}, start here` : t`${title}, open lessons`}
        onClick={() => onOpen(unit)}
        className={cn(
          'press-3d grid size-(--node) shrink-0 place-items-center rounded-[26px] border-4 border-ink outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60 hover:-translate-y-0.5 active:translate-y-1',
          LOOK[unit.state],
        )}
      >
        <span className="block size-[67%]">{pieces[unit.piece]?.()}</span>
      </button>
      <span className="flex min-w-0 flex-col items-start gap-1.5">
        <span className="arcade-label text-sm leading-tight">{title}</span>
        {current ? (
          <Chip tint="accent">
            {done > 0 ? (
              <Trans>
                {done} of {total} · keep going
              </Trans>
            ) : (
              <Trans>Start here</Trans>
            )}
          </Chip>
        ) : unit.stars !== null ? (
          <Stars value={unit.stars} size="sm" />
        ) : done > 0 ? (
          <Chip>
            <Trans>
              {done} of {total}
            </Trans>
          </Chip>
        ) : null}
      </span>
    </div>
  );
}
