import type { UnitProgressView } from '@rok/shared';
import { Lock } from 'lucide-react';
import type { CSSProperties } from 'react';
import { usePieces } from '@/boards/pieces';
import { cn } from '@/lib/utils';
import { Chip } from '@/ui/kit/Chip';
import { Stars } from '@/ui/kit/Stars';

const LOOK = {
  done: 'bg-primary shadow-[0_8px_0_var(--ink)]',
  current:
    'bg-accent shadow-[0_8px_0_var(--ink),0_0_0_6px_color-mix(in_oklab,var(--accent)_30%,transparent),0_0_40px_color-mix(in_oklab,var(--accent)_45%,transparent)]',
  locked: 'bg-surface-2 opacity-75 shadow-[0_8px_0_var(--ink)]',
} as const;

/** One unit on the school path: the button (piece art or a lock) plus its name and stars or "3 of 6". */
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
  const pieces = usePieces();
  const locked = unit.state === 'locked';
  return (
    <div className={cn('flex gap-2', labelSide === 'below' ? 'w-40 flex-col items-start' : 'items-center gap-4', className)} style={style}>
      <button
        type="button"
        aria-label={locked ? `${unit.title}, locked` : `${unit.title}, open lessons`}
        disabled={locked}
        onClick={() => onOpen(unit)}
        className={cn(
          'press-3d grid size-(--node) shrink-0 place-items-center rounded-[26px] border-4 border-ink outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60 enabled:hover:-translate-y-0.5 enabled:active:translate-y-1 disabled:cursor-not-allowed',
          LOOK[unit.state],
        )}
      >
        {locked ? (
          <Lock className="size-8 text-muted-foreground" strokeWidth={2.4} aria-hidden />
        ) : (
          <span className="block size-[67%]">{pieces[unit.piece]?.()}</span>
        )}
      </button>
      <span className="flex min-w-0 flex-col items-start gap-1.5">
        <span className={cn('arcade-label text-sm leading-tight', locked && 'text-muted-foreground')}>{unit.title}</span>
        {unit.state === 'current' ? (
          <Chip tint="accent">
            {unit.done} of {unit.total}
          </Chip>
        ) : unit.stars !== null ? (
          <Stars value={unit.stars} size="sm" />
        ) : null}
      </span>
    </div>
  );
}
