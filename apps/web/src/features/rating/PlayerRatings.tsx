import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { PlayerRating } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChartLineIcon } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Illustration, InfoHint, Panel } from '@/ui/kit';
import { CATEGORY_LABEL } from '../modes/shared/timeControl';
import { ratingText } from './ratingText';
import { TierBadge } from './TierBadge';

const HistoryDialog = lazy(() => import('./HistoryDialog'));

/** A player's Bullet, Blitz and Rapid ratings, overall or in this Discord server, with their graphs. Someone else without rated games shows nothing. */
export function PlayerRatings({ userId, isMe, scope }: { userId: string; isMe: boolean; scope: 'guild' | 'global' }) {
  const trpc = useTRPC();
  const { data } = useQuery(trpc.rating.player.queryOptions({ userId, scope }));
  if (!data || (data.length === 0 && !isMe)) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        <Trans>Ratings</Trans>
        <InfoHint title={msg`Ratings`}>
          <p>
            <Trans>
              From rated Classic games, one for each speed. You start at 800, or where the level you picked puts you. Beating a stronger
              player earns more, and losing to one costs less.
            </Trans>
          </p>
          <p className="mt-2">
            <Trans>A "?" means the rating is still settling: it jumps a lot in the first few games, or after a long break.</Trans>
          </p>
          <p className="mt-2">
            <Trans>Each Discord server also has its own ratings, from the games played there.</Trans>
          </p>
        </InfoHint>
      </h2>
      {data.length === 0 ? (
        <Panel className="flex flex-wrap items-center gap-3 p-4">
          <Illustration name="trophy" className="size-10" />
          <span className="min-w-0 flex-[1_1_12rem] text-sm font-semibold text-muted-foreground">
            <Trans>Play a rated Classic game to get your first rating.</Trans>
          </span>
          <Button asChild size="sm">
            <Link to="/play">
              <Trans>Play</Trans>
            </Link>
          </Button>
        </Panel>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
          {data.map((r) => (
            <li key={r.pool}>
              <RatingCard rating={r} userId={userId} scope={scope} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RatingCard({ rating: r, userId, scope }: { rating: PlayerRating; userId: string; scope: 'guild' | 'global' }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const { wins, draws, losses, peak } = r;
  return (
    <Panel className="flex h-full flex-col gap-2 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="arcade-label text-xs text-muted-foreground">{t(CATEGORY_LABEL[r.pool])}</span>
        <TierBadge rating={r} className="mr-auto" />
        {peak !== null && (
          <span className="text-xs font-bold text-muted-foreground">
            <Trans>Best {peak}</Trans>
          </span>
        )}
      </div>
      <div className="flex items-center gap-4">
        <span className="font-display text-4xl leading-none tabular-nums">{ratingText(r)}</span>
        {r.history.length > 1 && <Graph history={r.history} />}
      </div>
      <span className="text-xs font-bold text-muted-foreground">
        {t`${plural(wins, { one: '# win', other: '# wins' })} · ${plural(losses, { one: '# loss', other: '# losses' })} · ${plural(draws, { one: '# draw', other: '# draws' })}`}
      </span>
      {r.history.length > 1 && (
        <Button size="sm" variant="secondary" className="mt-auto" onClick={() => setOpen(true)}>
          <ChartLineIcon /> <Trans>History</Trans>
        </Button>
      )}
      {open && (
        <Suspense>
          <HistoryDialog userId={userId} scope={scope} pool={r.pool} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </Panel>
  );
}

/** The rating after each of the latest games, scaled to its own range. */
function Graph({ history }: { history: number[] }) {
  const low = Math.min(...history);
  const range = Math.max(1, Math.max(...history) - low);
  const last = history.length - 1;
  const points = history.map((rating, i) => `${(i / last) * 100},${36 - ((rating - low) / range) * 32}`).join(' ');
  return (
    <svg aria-hidden viewBox="0 0 100 40" preserveAspectRatio="none" className="h-10 min-w-0 flex-1">
      <polyline
        points={points}
        fill="none"
        stroke="var(--primary)"
        strokeWidth={3}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
