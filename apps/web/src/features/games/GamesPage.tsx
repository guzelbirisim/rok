import { Trans, useLingui } from '@lingui/react/macro';
import type { GameSummary } from '@rok/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronDown, Link2, Sparkles, Undo2 } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit';
import { Chip } from '@/ui/kit/Chip';
import { EmptyState } from '@/ui/kit/EmptyState';
import { ModeTile } from '@/ui/kit/ModeTile';
import { Stars } from '@/ui/kit/Stars';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { ChesscomLinkButton } from '../profile/ChesscomLink';
import { canReview } from '../replay/modeReplay';
import {
  formatGameDate,
  GAME_FILTERS,
  type GamesFilter,
  outcomeFor,
  questRowStars,
  rowChip,
  rowResult,
  rowTint,
  rowTitle,
} from './gameView';

const PAGE_SIZE = 20;

/** "Your games": every game the user played, saved or imported, newest first. */
export function GamesPage() {
  const { t } = useLingui();
  const [filter, setFilter] = useState<GamesFilter>('all');
  return (
    <div className="flex flex-col gap-4 pt-1">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col">
          <span className="arcade-label text-sm text-accent">
            <Trans>History</Trans>
          </span>
          <h1 className="arcade-title flex items-center gap-2 text-3xl sm:text-4xl">
            <Trans>Your games</Trans>
            <InfoHint title={t`Your games`}>
              <Trans>
                Every game you finish lands here. Replay it move by move, or open the review to see your mistakes and try them again.
              </Trans>
            </InfoHint>
          </h1>
        </div>
        <FilterChips value={filter} onChange={setFilter} />
      </header>
      <GameList filter={filter} />
    </div>
  );
}

function FilterChips({ value, onChange }: { value: GamesFilter; onChange: (f: GamesFilter) => void }) {
  const { t } = useLingui();
  const caption = GAME_FILTERS.find((f) => f.id === value)?.caption;
  return (
    <div className="flex min-w-0 flex-col gap-1.5 md:items-end">
      <div className="flex flex-wrap gap-x-2 gap-y-3 pt-0.5 pb-1 md:justify-end">
        {GAME_FILTERS.map((f) => {
          const active = f.id === value;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(f.id)}
              className={cn(
                'press-3d arcade-edge arcade-label shrink-0 rounded-[12px] px-3.5 py-2 text-xs outline-none [--press-depth:3px] focus-visible:ring-4 focus-visible:ring-ring/60',
                active
                  ? 'bg-white text-ink [--press-edge:var(--ink)]'
                  : 'bg-card text-foreground [--press-edge:var(--ink)] hover:bg-surface-2',
              )}
            >
              {t(f.label)}
            </button>
          );
        })}
      </div>
      <p className="text-xs font-bold text-muted-foreground">{caption && t(caption)}</p>
    </div>
  );
}

function GameList({ filter }: { filter: GamesFilter }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const me = useUser();
  const query = useInfiniteQuery(
    trpc.games.list.infiniteQueryOptions(
      { limit: PAGE_SIZE, origin: filter === 'all' ? undefined : filter },
      { getNextPageParam: (page) => page.nextCursor ?? undefined },
    ),
  );
  const sentinel = useAutoLoadMore(() => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  });

  if (query.isPending) return <ListSkeleton />;
  if (query.isError)
    return (
      <EmptyState
        illustration="dizzyFace"
        title={t`Couldn't load your games`}
        description={errorMessage(query.error)}
        action={
          <Button onClick={() => void query.refetch()}>
            <Trans>Try again</Trans>
          </Button>
        }
      />
    );

  const games = query.data.pages.flatMap((p) => p.items);
  if (games.length === 0) return <EmptyGames filter={filter} />;
  const now = Date.now();

  return (
    <div className="flex flex-col gap-2.5">
      <ul className="flex flex-col gap-2.5">
        {games.map((g) => (
          <li key={g.id}>
            <GameRow game={g} myId={me.id} now={now} />
          </li>
        ))}
      </ul>
      {query.hasNextPage && (
        <div ref={sentinel} className="flex justify-center pt-2">
          <Button variant="secondary" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
            <ChevronDown /> {query.isFetchingNextPage ? <Trans>Loading…</Trans> : <Trans>Load more</Trans>}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Calls `load` whenever the element given the returned ref scrolls into view. */
function useAutoLoadMore(load: () => void) {
  const loadRef = useRef(load);
  loadRef.current = load;
  // A callback ref attaches the observer whenever the sentinel mounts (it doesn't exist while loading).
  return useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadRef.current();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
}

const RESULT_COLORS = { win: 'text-primary', loss: 'text-warning', draw: 'text-foreground', none: 'text-muted-foreground' } as const;

function GameRow({ game, myId, now }: { game: GameSummary; myId: string; now: number }) {
  const { t, i18n } = useLingui();
  const outcome = outcomeFor(game, myId);
  const title = rowTitle(i18n, game, myId);
  const stars = game.origin === 'daily' && outcome !== 'none' ? questRowStars(game, outcome) : null;
  return (
    <div className="arcade-panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3.5 py-3 [grid-template-areas:'chip_date''title_title''result_actions'] md:grid-cols-[10rem_minmax(0,1fr)_minmax(9rem,13rem)_5.5rem_auto] md:gap-x-4 md:px-4 md:[grid-template-areas:'chip_title_result_date_actions']">
      <Chip tint={rowTint(game)} className="max-w-full truncate [grid-area:chip]">
        {rowChip(i18n, game)}
      </Chip>
      <Link
        to="/games/$id"
        params={{ id: game.id }}
        className="truncate font-extrabold outline-none [grid-area:title] hover:underline focus-visible:ring-4 focus-visible:ring-ring/60"
        title={title}
      >
        {title}
      </Link>
      <span className="flex min-w-0 items-center gap-2.5 [grid-area:result]">
        <span className={cn('font-extrabold leading-tight', RESULT_COLORS[outcome])}>{rowResult(i18n, game, myId)}</span>
        {stars !== null && <Stars value={stars} size="sm" />}
      </span>
      <span className="text-right text-xs font-bold text-muted-foreground [grid-area:date] md:text-left">
        {formatGameDate(i18n, game.endedAt, now)}
      </span>
      <span className="flex items-center gap-2 [grid-area:actions]">
        <Tip label={t`Replay`}>
          <Button asChild variant="secondary" size="icon-sm" aria-label={t`Replay`}>
            <Link to="/games/$id" params={{ id: game.id }}>
              <Undo2 />
            </Link>
          </Button>
        </Tip>
        {/* Modes with their own replay (Chaos, Bughouse, 4 Player Chess) aren't chess the reviewer can read. */}
        {canReview(game.mode) && (
          <Button asChild variant="accent" size="sm">
            <Link to="/games/$id/review" params={{ id: game.id }}>
              <Sparkles className="hidden min-[420px]:block" /> <Trans>Review</Trans>
            </Link>
          </Button>
        )}
      </span>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-2.5" aria-busy>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-28 rounded-[18px] md:h-16" />
      ))}
    </div>
  );
}

/** Imports start on the profile, from a linked chess.com account: link it right here if it isn't yet. */
function NothingImported() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const linked = useQuery(trpc.chesscom.link.queryOptions()).data?.linked;
  return (
    <EmptyState
      illustration="books"
      title={t`Nothing imported yet`}
      description={
        linked
          ? t`Open your profile to bring in your chess.com games.`
          : t`Link your chess.com account, then bring your games in from your profile.`
      }
      action={
        linked ? (
          <Button asChild>
            <Link to="/profile">
              <Trans>Open your profile</Trans>
            </Link>
          </Button>
        ) : (
          <ChesscomLinkButton>
            <Link2 /> <Trans>Link chess.com</Trans>
          </ChesscomLinkButton>
        )
      }
    />
  );
}

function EmptyGames({ filter }: { filter: GamesFilter }) {
  const { t } = useLingui();
  if (filter === 'import') return <NothingImported />;
  if (filter === 'daily')
    return (
      <EmptyState
        illustration="calendar"
        title={t`No quests yet`}
        description={t`One position a day for the whole server. Beat the bot for stars.`}
        action={
          <Button asChild>
            <Link to="/daily">
              <Trans>Play today's quest</Trans>
            </Link>
          </Button>
        }
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <EmptyState
        illustration="sleeping"
        title={filter === 'all' ? t`No games yet` : filter === 'live' ? t`No games with friends yet` : t`No bot games yet`}
        description={t`Finished games land here, ready to replay and review.`}
      />
      <ModeTile
        href={filter === 'computer' ? '/computer' : '/play'}
        size="sm"
        title={filter === 'computer' ? t`Pick a bot` : t`Play a friend`}
        subtitle={t`Your first game is one tap away`}
        illustration={filter === 'computer' ? 'robot' : 'crossedSwords'}
        tint={filter === 'computer' ? 'computer' : 'play'}
      />
    </div>
  );
}
