import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { STANDINGS_WINDOW, type StandingRow, type TournamentView } from '@rok/shared';
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { useDebounced } from '@/lib/useDebounced';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { SearchField } from '@/ui/kit/SearchField';
import { Skeleton } from '@/ui/skeleton';
import { Standings } from './Standings';

/** From this many players a name search helps. */
const SEARCH_FROM = 13;
/** How often pages past the live window refresh while the tournament runs. */
const REFRESH_MS = 5000;

/**
 * The standings: the view's top rows, more 50 at a time on request, a name search, and your own row (with its
 * neighbours under the list) that sticks to the bottom of the screen while it's further down than the list goes.
 */
export function StandingsBoard({ view }: { view: TournamentView }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const me = useUser();
  const [typed, setTyped] = useState('');
  const query = useDebounced(typed.trim(), 250);
  const [extraPages, setExtraPages] = useState(0);
  const refetchInterval = view.status === 'finished' ? false : REFRESH_MS;

  // The view lists the top rows, then your row and its neighbours when you're further down.
  const top = view.standings.slice(0, STANDINGS_WINDOW);
  const neighbours = view.standings.slice(STANDINGS_WINDOW);
  const more = useQueries({
    queries: Array.from({ length: extraPages }, (_, k) => ({
      ...trpc.tournaments.standings.queryOptions({ id: view.id, offset: STANDINGS_WINDOW * (k + 1), limit: STANDINGS_WINDOW, query: '' }),
      refetchInterval,
    })),
  });
  const search = useQuery({
    ...trpc.tournaments.standings.queryOptions({ id: view.id, offset: 0, limit: STANDINGS_WINDOW, query }),
    enabled: query !== '',
    placeholderData: keepPreviousData,
    refetchInterval,
  });

  if (view.standings.length === 0) {
    return <EmptyState illustration="sleeping" title={msg`Nobody yet`} description={msg`Be the first to join!`} className="py-6" />;
  }

  const searching = query !== '';
  const listed: StandingRow[] = searching ? (search.data?.rows ?? []) : [...top, ...more.flatMap((q) => q.data?.rows ?? [])];
  const loadingMore = more.some((q) => q.isPending);
  const listedIds = new Set(listed.map((r) => r.user.id));
  // Your row and its neighbours when the list doesn't reach it yet.
  const near =
    !searching && neighbours.some((r) => r.user.id === me.id) && !listedIds.has(me.id)
      ? neighbours.filter((r) => !listedIds.has(r.user.id))
      : [];
  const mineAt = near.findIndex((r) => r.user.id === me.id);
  const hasMore = !searching && listed.length < view.playerCount;

  return (
    <div className="flex flex-col gap-2">
      {(view.playerCount >= SEARCH_FROM || typed !== '') && (
        <SearchField value={typed} onChange={setTyped} label={t`Find a player`} className="px-1 pb-1" />
      )}
      {searching && search.data && listed.length === 0 ? (
        <p className="px-1 text-sm font-semibold text-muted-foreground">
          <Trans>Nobody by that name.</Trans>
        </p>
      ) : searching && !search.data ? (
        <Skeleton className="h-13" />
      ) : (
        <Standings rows={listed} format={view.format} />
      )}
      {hasMore && (
        <Button variant="quiet" size="sm" className="self-center" disabled={loadingMore} onClick={() => setExtraPages((n) => n + 1)}>
          <Trans>Show 50 more</Trans>
        </Button>
      )}
      {mineAt >= 0 && (
        <>
          {mineAt > 0 && <Standings rows={near.slice(0, mineAt)} format={view.format} />}
          {/* Only your row sticks, so short screens keep the list in sight. A direct child of the column, so it sticks the whole way down. */}
          <div className="sticky bottom-[calc(var(--shell-bottom,0px)+0.5rem)] z-10 rounded-[16px] border-3 border-ink bg-card p-1 shadow-[0_4px_0_var(--ink)]">
            <Standings rows={near.slice(mineAt, mineAt + 1)} format={view.format} />
          </div>
          {mineAt < near.length - 1 && <Standings rows={near.slice(mineAt + 1)} format={view.format} />}
        </>
      )}
    </div>
  );
}
