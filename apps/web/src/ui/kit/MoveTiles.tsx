import { useLingui } from '@lingui/react/macro';
import { cn } from '@/lib/utils';
import { type MoveQuality, TILE_LEGEND, type TileKind, tileLook } from './move-tiles';

export interface MoveTilesProps {
  /** One entry per move, in order; `null` while it hasn't been analyzed. */
  moves: readonly (MoveQuality | null)[];
  /** `xs` fits the hundred moves of a long quest in a few rows. */
  size?: 'xs' | 'sm' | 'md';
  /** Show what the colors and marks mean under the tiles. */
  legend?: boolean;
  className?: string;
}

const KIND_BG: Record<TileKind, string> = {
  good: 'bg-primary',
  inaccuracy: 'bg-star',
  mistake: 'bg-warning',
  blunder: 'bg-destructive',
  pending: 'bg-surface-2',
};

const SIZES = {
  xs: 'size-3 rounded-[3px] border text-[9px]',
  sm: 'size-5 rounded-[5px] border-2 text-[11px]',
  md: 'size-7 rounded-[7px] border-3 text-sm',
};

function Tile({ kind, mark, size }: { kind: TileKind; mark: string; size: keyof typeof SIZES }) {
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center border-ink font-sans leading-none font-black text-ink', SIZES[size], KIND_BG[kind])}
    >
      {mark}
    </span>
  );
}

/**
 * One tile per move colored by quality, with marks (· inaccuracy, ? mistake, ?? blunder) so color is
 * never the only signal. Screen readers get the list of moves in words.
 */
export function MoveTiles({ moves, size = 'md', legend = false, className }: MoveTilesProps) {
  const { t, i18n } = useLingui();
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <ol aria-label={t`Your moves`} className={cn('flex flex-wrap', size === 'xs' ? 'gap-0.5' : 'gap-1')}>
        {moves.map((q, i) => {
          const look = tileLook(q);
          const move = i + 1;
          const quality = i18n._(look.label);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: moves only ever append
            <li key={i}>
              <Tile kind={look.kind} mark={look.mark} size={size} />
              <span className="sr-only">{t`Move ${move}: ${quality}`}</span>
            </li>
          );
        })}
      </ol>
      {legend && (
        <ul aria-hidden className="flex flex-wrap gap-x-3 gap-y-1">
          {TILE_LEGEND.map((look) => (
            <li key={look.kind} className="arcade-label flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Tile kind={look.kind} mark={look.mark} size="sm" />
              {i18n._(look.label)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
