import { useLingui } from '@lingui/react/macro';
import type { MoveReview, Side } from '@rok/rules';
import { cn } from '@/lib/utils';
import { CLASSIFICATION } from './labels';
import type { ReviewModel } from './useReview';

/** Full moves per band; longer games wrap into more bands instead of scrolling sideways. */
const BAND = 20;

/**
 * The move timeline: one row of tiles per player, a column per full move, colored by quality with
 * the same marks as MoveTiles. Tapping a tile jumps to the position after that move.
 */
export function Timeline({
  model,
  ply,
  onSelect,
  className,
}: {
  model: ReviewModel;
  ply: number;
  onSelect: (ply: number) => void;
  className?: string;
}) {
  const { t } = useLingui();
  const { reviews, steps, firstMover, names, isPlayer, mySide } = model;
  const offset = firstMover === 'black' ? 1 : 0;
  const columns = Math.max(1, Math.ceil((steps.length + offset) / 2));
  const order: Side[] = isPlayer ? [mySide, mySide === 'white' ? 'black' : 'white'] : ['white', 'black'];
  const bands = Array.from({ length: Math.ceil(columns / BAND) }, (_, b) => b * BAND);
  const sans = steps.map((s) => s.san);
  return (
    <div className={cn('grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1', className)}>
      {bands.map((start) =>
        order.map((side) => (
          <Row
            key={`${start}-${side}`}
            label={isPlayer && side === mySide ? t`You` : names[side]}
            first={side === firstMover ? 0 : 1}
            start={start}
            width={Math.min(BAND, columns)}
            offset={offset}
            reviews={reviews}
            sans={sans}
            ply={ply}
            onSelect={onSelect}
          />
        )),
      )}
    </div>
  );
}

function Row({
  label,
  first,
  start,
  width,
  offset,
  reviews,
  sans,
  ply,
  onSelect,
}: {
  label: string;
  /** Index of this player's first move. */
  first: number;
  /** Columns per band: short games get full-size tiles. */
  width: number;
  /** First full-move column of this band. */
  start: number;
  offset: number;
  reviews: readonly (MoveReview | null)[];
  sans: string[];
  ply: number;
  onSelect: (ply: number) => void;
}) {
  const { t } = useLingui();
  const tiles: number[] = [];
  for (let i = first; i < sans.length; i += 2) {
    const column = Math.floor((i + offset) / 2);
    if (column >= start && column < start + BAND) tiles.push(i);
  }
  return (
    <>
      <span className="arcade-label max-w-20 truncate text-[11px] text-muted-foreground">{label}</span>
      <ol
        className="grid gap-[3px]"
        style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 1.5rem))` }}
        aria-label={t`Moves of ${label}`}
      >
        {tiles.map((i) => {
          const review = reviews[i] ?? null;
          const style = review ? CLASSIFICATION[review.classification] : null;
          const current = ply === i + 1;
          const san = sans[i];
          return (
            <li key={i} style={{ gridColumn: Math.floor((i + offset) / 2) - start + 1 }}>
              <button
                type="button"
                onClick={() => onSelect(i + 1)}
                aria-label={style ? `${sans[i]}: ${t(style.label)}` : t`${san}: not checked yet`}
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'grid h-5 w-full place-items-center overflow-hidden rounded-[5px] border-2 border-ink text-[10px] leading-none font-black text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  !style && 'bg-surface-2',
                  current && 'ring-2 ring-white ring-offset-1 ring-offset-ink',
                )}
                style={style ? { backgroundColor: style.color, opacity: current || style.mark ? 1 : 0.72 } : undefined}
              >
                {style?.mark}
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
