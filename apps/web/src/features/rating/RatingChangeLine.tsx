import { Trans, useLingui } from '@lingui/react/macro';
import type { Color, RatingChange } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { burstConfetti } from '@/lib/confetti';
import { playSound } from '@/lib/sound';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { SideMark } from '@/ui/kit/PlayerChip';
import { CATEGORY_LABEL } from '../modes/shared/timeControl';
import { changeText, ratingText } from './ratingText';
import { TierBadge } from './TierBadge';

/**
 * "Rapid 812? +34" after a rated game: the viewer's rating, or both players' for someone watching. A game in a
 * Discord server moves two ratings, so it gets "This server 812? +34" and "Everyone 1040 +9". A tier the player
 * had never been in gets its own line, with confetti when the game `justEnded`.
 */
export function RatingChangeLine({ gameId, side, justEnded }: { gameId: string; side: Color | null; justEnded: boolean }) {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const { data } = useQuery(trpc.rating.game.queryOptions({ id: gameId }));
  const newTier = side !== null && data?.newTier[side] === true;
  useEffect(() => {
    if (!newTier || !justEnded) return;
    burstConfetti();
    playSound('win');
  }, [newTier, justEnded]);
  if (!data) return null;
  const percent = i18n.number(data.weight, { style: 'percent' });
  return (
    <span role="status" className="flex flex-col gap-1.5 self-stretch rounded-[12px] bg-ink px-3 py-1.5">
      {data.server && <Line label={t`This server`} changes={data.server} side={side} />}
      <Line label={data.server ? t`Everyone` : t(CATEGORY_LABEL[data.pool])} changes={data.overall} side={side} />
      {newTier && (
        <span className={cn('flex items-center justify-between gap-3 text-sm font-extrabold', justEnded && 'animate-title-slam')}>
          <Trans>You reached a new tier!</Trans>
          <TierBadge rating={data.overall[side].after} />
        </span>
      )}
      {data.weight < 1 && (
        <span className="text-xs font-semibold text-muted-foreground">
          <Trans>Counted {percent}: you two played several rated games today.</Trans>
        </span>
      )}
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
