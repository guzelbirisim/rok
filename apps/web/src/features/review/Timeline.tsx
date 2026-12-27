import { useLingui } from '@lingui/react/macro';
import type { MoveReview, Side } from '@rok/rules';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { SideMark } from '@/ui/kit';
import { CLASSIFICATION } from './labels';
import { timelineBand } from './model';
import type { ReviewModel } from './useReview';

/** Full moves per band before the timeline is measured. */
const BAND = 20;
/** Narrowest tile ("??" fits in it), and the gap between tiles (gap-[3px]): a longer game wraps into another band instead. */
const MIN_TILE = 16;
const TILE_GAP = 3;
/** The side mark that starts each row (18px) and the gap after it (gap-x-1.5). */
const ROW_MARK = 18 + 6;

/**
 * The move timeline: one row of tiles per player, a column per full move, colored by quality with
 * its annotation glyph. Rows start with the player's side mark, named once above, so the tiles
 * get the width. Tapping a tile jumps to the position after that move.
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
  const [ref, { width }] = useElementSize<HTMLDivElement>();
  const { reviews, steps, firstMover, names, isPlayer, mySide } = model;
  const offset = firstMover === 'black' ? 1 : 0;
  const columns = Math.max(1, Math.ceil((steps.length + offset) / 2));
  const fits = width > 0 ? Math.floor((width - ROW_MARK + TILE_GAP) / (MIN_TILE + TILE_GAP)) : BAND;
  const band = timelineBand(columns, fits);
  const order: Side[] = isPlayer ? [mySide, mySide === 'white' ? 'black' : 'white'] : ['white', 'black'];
  const label = (side: Side) => (isPlayer && side === mySide ? t`You` : names[side]);
  const bands = Array.from({ length: Math.ceil(columns / band) }, (_, b) => b * band);
  const sans = steps.map((s) => s.san);
  return (
    <div ref={ref} className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {order.map((side) => (
          <span key={side} className="flex min-w-0 items-center gap-1.5">
            <SideMark color={side} size="xs" />
            <span className="arcade-label truncate text-[11px] text-muted-foreground">{label(side)}</span>
          </span>
        ))}
      </div>
      {bands.map((start) => (
        <div key={start} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-1.5 gap-y-1">
          {order.map((side) => (
            <Row
              key={side}
              side={side}
              label={label(side)}
              first={side === firstMover ? 0 : 1}
              start={start}
              band={band}
              width={Math.min(band, columns)}
              offset={offset}
              reviews={reviews}
              sans={sans}
              ply={ply}
              onSelect={onSelect}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function Row({
  side,
  label,
  first,
  start,
  band,
  width,
  offset,
  reviews,
  sans,
  ply,
  onSelect,
}: {
  side: Side;
  label: string;
  /** Index of this player's first move. */
  first: number;
  /** First full-move column of this band. */
  start: number;
  /** Full moves per band. */
  band: number;
  /** Columns drawn: short games get full-size tiles. */
  width: number;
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
    if (column >= start && column < start + band) tiles.push(i);
  }
  return (
    <>
      <span aria-hidden className="flex">
        <SideMark color={side} size="sm" />
      </span>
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
                  'grid h-5 w-full place-items-center overflow-hidden rounded-[5px] border-2 border-ink text-[10px] leading-none font-black tracking-tighter text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
