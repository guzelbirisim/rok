import { type GameSummary, gameImagePath, movesText, timeControlText } from '@chessdc/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, Hash, Timer } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Badge } from '@/ui/badge';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Illustration } from '@/ui/kit/Illustration';
import { ModeTile } from '@/ui/kit/ModeTile';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { formatGameDate, GAME_FILTERS, type GamesFilter, ORIGINS, opponentOf, outcomeFor } from './gameView';
import { ResultBadge } from './OutcomeBadge';
import { modeLabel, playerVisual } from './players';

const PAGE_SIZE = 20;

/** "Your games": every game the user played, saved or imported, newest first. */
export function GamesPage() {
  const [filter, setFilter] = useState<GamesFilter>('all');
  return (
    <div className="flex flex-col gap-5 pt-2">
      <header className="flex items-center gap-3">
        <Illustration name="books" className="size-14 sm:size-16" />
        <div className="flex flex-col">
          <h1 className="flex items-center gap-2 font-display text-3xl font-semibold">
            Your games
            <InfoHint title="Your games">
              Every game you finish lands here. Tap one to watch it again move by move, review your mistakes or share it.
            </InfoHint>
          </h1>
          <p className="font-semibold text-muted-foreground">Replay, review, share</p>
        </div>
      </header>
      <FilterChips value={filter} onChange={setFilter} />
      <GameList filter={filter} />
    </div>
  );
}

function FilterChips({ value, onChange }: { value: GamesFilter; onChange: (f: GamesFilter) => void }) {
  const caption = GAME_FILTERS.find((f) => f.id === value)?.caption;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {GAME_FILTERS.map((f) => {
          const active = f.id === value;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(f.id)}
              style={tintStyle(f.id === 'all' ? 'grape' : ORIGINS[f.id].tint)}
              className={cn(
                'press-3d inline-flex shrink-0 items-center gap-1.5 rounded-full py-1.5 pr-4 pl-2 font-display font-semibold outline-none [--press-depth:3px] focus-visible:ring-4 focus-visible:ring-ring/60',
                active
                  ? 'bg-(--tint) text-white [--press-edge:color-mix(in_oklab,var(--tint)_55%,black)] [text-shadow:0_1px_0_rgb(0_0_0/0.25)]'
                  : 'bg-surface-2 text-muted-foreground [--press-edge:var(--surface-3)] hover:text-foreground',
              )}
            >
              <Illustration name={f.illustration} className="size-6 drop-shadow-none" />
              {f.label}
            </button>
          );
        })}
      </div>
      <p className="text-sm font-semibold text-muted-foreground">{caption}</p>
    </div>
  );
}

function GameList({ filter }: { filter: GamesFilter }) {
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
        title="Couldn't load your games"
        description={errorMessage(query.error)}
        action={<Button onClick={() => void query.refetch()}>Try again</Button>}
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
            <ChevronDown /> {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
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

function GameRow({ game, myId, now }: { game: GameSummary; myId: string; now: number }) {
  const origin = ORIGINS[game.origin];
  const opponent = opponentOf(game, myId);
  const mode = modeLabel(game.mode);
  // Imports and other saved games: show both players.
  const title = opponent ? playerVisual(opponent) : null;
  const white = playerVisual(game.white);
  const black = playerVisual(game.black);
  return (
    <Link
      to="/games/$id"
      params={{ id: game.id }}
      style={tintStyle(origin.tint)}
      className="group flex items-center gap-3 rounded-3xl border bg-card p-2.5 pr-3 shadow-soft outline-none transition-[transform,background-color] hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-[0.99]"
    >
      <img
        src={gameImagePath(game.id)}
        alt=""
        loading="lazy"
        className="size-16 shrink-0 rounded-2xl bg-surface-2 shadow-[0_3px_0_rgb(0_0_0/0.3)] sm:size-20"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {title ? (
          <span className="flex min-w-0 items-center gap-2">
            <UserAvatar user={title} size="xs" />
            <span className="truncate font-display text-lg leading-tight font-semibold">
              <span className="text-muted-foreground">vs </span>
              {title.name}
            </span>
          </span>
        ) : (
          <span className="truncate font-display text-lg leading-tight font-semibold">
            {white.name} <span className="text-muted-foreground">vs</span> {black.name}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          <Badge variant="tint">
            <Illustration name={origin.illustration} className="size-4 drop-shadow-none" />
            {origin.label}
          </Badge>
          {mode && <Badge variant="outline">{mode}</Badge>}
          <span className="inline-flex items-center gap-0.5">
            <Hash className="size-3.5" />
            {movesText(game.moveCount)}
          </span>
          <span className="hidden items-center gap-0.5 min-[420px]:inline-flex">
            <Timer className="size-3.5" />
            {timeControlText(game.timeControl)}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        <ResultBadge outcome={outcomeFor(game, myId)} result={game.result} />
        <span className="text-xs font-semibold text-muted-foreground">{formatGameDate(game.endedAt, now)}</span>
      </span>
      <ChevronRight className="hidden size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block" />
    </Link>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-2.5" aria-busy>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-21 rounded-3xl sm:h-25" />
      ))}
    </div>
  );
}

function EmptyGames({ filter }: { filter: GamesFilter }) {
  if (filter === 'import')
    return (
      <EmptyState
        illustration="books"
        title="Nothing imported yet"
        description="Bring in your chess.com games from your profile."
        action={
          <Button asChild>
            <Link to="/profile">Go to my profile</Link>
          </Button>
        }
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <EmptyState
        illustration="sleeping"
        title={filter === 'all' ? 'No games yet' : `No ${ORIGINS[filter].label.toLowerCase()} games yet`}
        description="Finished games land here, ready to replay."
      />
      <ModeTile
        href="/play"
        size="sm"
        title="Play a friend"
        subtitle="Your first game is one tap away"
        illustration="crossedSwords"
        tint="play"
      />
    </div>
  );
}
