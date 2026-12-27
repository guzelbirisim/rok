import { useLingui } from '@lingui/react/macro';
import type { Color, RatingChange } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { SideMark } from '@/ui/kit/PlayerChip';
import { CATEGORY_LABEL } from '../modes/shared/timeControl';
import { changeText, ratingText } from './ratingText';

/** "Rapid 812? +34" after a rated game: the viewer's rating, or both players' for someone watching. */
export function RatingChangeLine({ gameId, side }: { gameId: string; side: Color | null }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const { data } = useQuery(trpc.rating.game.queryOptions({ id: gameId }));
  if (!data) return null;
  return (
    <span
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 self-stretch rounded-[12px] bg-ink px-3 py-1.5"
    >
      <span className="arcade-label text-xs text-accent">{t(CATEGORY_LABEL[data.pool])}</span>
      {side ? (
        <Change change={data[side]} />
      ) : (
        (['white', 'black'] as const).map((color) => (
          <span key={color} className="flex items-center gap-1.5">
            <SideMark color={color} size="sm" />
            <Change change={data[color]} />
          </span>
        ))
      )}
    </span>
  );
}

function Change({ change: { before, after } }: { change: RatingChange }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="font-display text-xl leading-none tabular-nums">{ratingText(after)}</span>
      <span
        className={cn(
          'text-sm font-black tabular-nums',
          after.rating > before.rating ? 'text-primary' : after.rating < before.rating ? 'text-warning' : 'text-muted-foreground',
        )}
      >
        {changeText(before.rating, after.rating)}
      </span>
    </span>
  );
}
