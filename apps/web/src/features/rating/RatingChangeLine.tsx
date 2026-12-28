import { useLingui } from '@lingui/react/macro';
import type { Color, RatingChange } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { SideMark } from '@/ui/kit/PlayerChip';
import { CATEGORY_LABEL } from '../modes/shared/timeControl';
import { changeText, ratingText } from './ratingText';

/**
 * "Rapid 812? +34" after a rated game: the viewer's rating, or both players' for someone watching. A game in a
 * Discord server moves two ratings, so it gets "This server 812? +34" and "Everyone 1040 +9".
 */
export function RatingChangeLine({ gameId, side }: { gameId: string; side: Color | null }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const { data } = useQuery(trpc.rating.game.queryOptions({ id: gameId }));
  if (!data) return null;
  return (
    <span role="status" className="flex flex-col gap-1.5 self-stretch rounded-[12px] bg-ink px-3 py-1.5">
      {data.server && <Line label={t`This server`} changes={data.server} side={side} />}
      <Line label={data.server ? t`Everyone` : t(CATEGORY_LABEL[data.pool])} changes={data.overall} side={side} />
    </span>
  );
}

function Line({ label, changes, side }: { label: string; changes: Record<Color, RatingChange>; side: Color | null }) {
  return (
    <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <span className="arcade-label text-xs text-accent">{label}</span>
      {side ? (
        <Change change={changes[side]} />
      ) : (
        (['white', 'black'] as const).map((color) => (
          <span key={color} className="flex items-center gap-1.5">
            <SideMark color={color} size="sm" />
            <Change change={changes[color]} />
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
