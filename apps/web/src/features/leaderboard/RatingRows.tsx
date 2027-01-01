import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { RatingBoardEntry } from '@rok/shared';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { ratingText } from '../rating/ratingText';
import { TierBadge } from '../rating/TierBadge';
import { meBelow } from './board';

const RANK_COLORS = ['text-primary', 'text-accent', 'text-warning'];

export function Row({ rank, mine, children }: { rank: number | null; mine: boolean; children: ReactNode }) {
  return (
    <li
      className={cn(
        'flex min-h-14 items-center gap-3 rounded-[14px] border-2 border-transparent px-2 py-1.5 sm:gap-4 sm:px-3',
        mine && 'border-accent bg-[color-mix(in_oklab,var(--accent)_12%,var(--card))]',
      )}
    >
      <span
        className={cn(
          'min-w-6 shrink-0 text-center font-display text-xl tabular-nums',
          rank && rank <= 3 ? RANK_COLORS[rank - 1] : 'text-muted-foreground',
        )}
      >
        {rank ?? '·'}
      </span>
      {children}
    </li>
  );
}

/** Players by rating, each with a tier; your own row comes along when it's below the listed ones. */
export function RatingRows({ entries, me }: { entries: RatingBoardEntry[]; me: RatingBoardEntry | null }) {
  const { t } = useLingui();
  const myId = useUser().id;
  const below = meBelow(entries, me);
  const row = (e: RatingBoardEntry) => (
    <Row key={e.user.id} rank={e.rank} mine={e.user.id === myId}>
      <UserAvatar user={e.user} size="sm" />
      <Link to="/u/$id" params={{ id: e.user.id }} className="flex min-w-0 flex-1 flex-col leading-tight hover:underline">
        <span className="truncate font-extrabold">{e.user.id === myId ? t`You` : e.user.name}</span>
        <span className="truncate text-xs font-bold text-muted-foreground">
          {e.provisional ? <Trans>Settling</Trans> : t`${plural(e.games, { one: '# game', other: '# games' })}`}
        </span>
      </Link>
      <span className="flex shrink-0 items-center gap-2">
        <TierBadge rating={e} iconOnly />
        <span className={cn('min-w-14 text-right font-display text-xl tabular-nums', e.provisional && 'text-muted-foreground')}>
          {ratingText(e)}
        </span>
      </span>
    </Row>
  );
  return (
    <ol className="flex flex-col gap-1">
      {entries.map(row)}
      {below && (
        <>
          <li aria-hidden className="py-1 text-center text-muted-foreground">
            ⋯
          </li>
          {row(below)}
        </>
      )}
    </ol>
  );
}
