import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ModeId, WatchGame, WatchIndexEntry } from '@rok/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { track } from '@/lib/telemetry';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { EmptyState } from '@/ui/kit/EmptyState';
import { InfoHint } from '@/ui/kit/InfoHint';
import { SearchField } from '@/ui/kit/SearchField';
import { Skeleton } from '@/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { Tip } from '@/ui/tooltip';
import { modeInfo } from '../modes/registry';
import { useRoom } from '../room/RoomProvider';
import { useRoomSearch } from '../room/useRoomSearch';
import { SessionScreen } from '../session/SessionScreen';
import { GameMini } from './GameMini';
import { GamesRail } from './GamesRail';
import { watchSearch } from './search';
import { type RoomBoardsFeed, useRoomBoards, useWatchIndex } from './useRoomBoards';
import { gridFit, MINI_ROWS_PX, sortGames, unitsOf } from './watchGames';

const GAP = 12;
/** Smallest board a page is sized for: a page holds as many as fit at this size. */
const PAGE_BOARD = 120;
/** Most boards one page asks for (the server sends at most 24 per feed). */
const PAGE_MAX = 24;
/** Games in the rail beside a focused game. */
const RAIL = 8;
/** From this many games a player search helps. */
const SEARCH_FROM = 12;

type Who = 'all' | 'room' | 'tournament';

/**
 * /watch: the room's live games, a page of mini boards at a time. The list (filters, search, pages) comes
 * from the light watch index; boards come only for the games on screen. Tap one to focus it: it opens big
 * (the normal spectator screen) with the next games of the same filter as a rail; Back returns to the grid.
 * `tournament` narrows it to one tournament's games.
 */
export function WatchPage({ focus, tournament, room }: { focus?: string; tournament?: string; room?: string }) {
  const { t } = useLingui();
  useRoomSearch(room, '/watch');
  const index = useWatchIndex();
  const me = useUser();
  const compact = useIsCompact();
  const navigate = useNavigate();
  const roomRef = useRoom().ref;
  const [who, setWho] = useState<Who>('all');
  const [mode, setMode] = useState<ModeId | 'all'>('all');
  const [query, setQuery] = useState('');
  const all = useMemo(
    () =>
      sortGames(
        (index?.games ?? []).filter((g) => !tournament || g.tournamentId === tournament),
        me.id,
      ),
    [index, tournament, me.id],
  );
  const modes = [...new Set(all.map((g) => g.mode))];
  // A chip shows only when it narrows the list: some games match it and some don't.
  const someElsewhere = !tournament && all.some((g) => !g.inRoom) && all.some((g) => g.inRoom);
  const someTournament = !tournament && all.some((g) => g.tournamentId !== null) && all.some((g) => g.tournamentId === null);
  // A filter whose chip went away (those games ended) stops narrowing, so the list never empties behind a hidden chip.
  const whoOn: Who = (who === 'room' && someElsewhere) || (who === 'tournament' && someTournament) ? who : 'all';
  const modeOn = modes.length > 1 && mode !== 'all' && modes.includes(mode) ? mode : 'all';
  const games = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return all.filter(
      (g) =>
        (whoOn === 'all' || (whoOn === 'room' ? g.inRoom : g.tournamentId !== null)) &&
        (modeOn === 'all' || g.mode === modeOn) &&
        (!q || g.seats.some((s) => s.user?.name.toLocaleLowerCase().includes(q))),
    );
  }, [all, whoOn, modeOn, query]);
  useEffect(() => track('watch_all', { action: 'opened' }), []);
  const toGrid = () => void navigate({ to: '/watch', search: watchSearch(roomRef, tournament ? { tournament } : {}) });
  const select = (game: WatchGame) => {
    if (game.seats.some((s) => s.user?.id === me.id)) void navigate({ to: '/s/$id', params: { id: game.id } });
    else {
      track('watch_all', { action: 'focused' });
      void navigate({ to: '/watch', search: watchSearch(roomRef, { focus: game.id, ...(tournament && { tournament }) }) });
    }
  };

  // The rail beside a focused game: the games after it in the same filter, wrapping round.
  const railIds = useMemo(() => {
    if (!focus) return [];
    const at = games.findIndex((g) => g.id === focus);
    const next = at < 0 ? games : [...games.slice(at + 1), ...games.slice(0, at)];
    return next.slice(0, RAIL).map((g) => g.id);
  }, [focus, games]);
  const railFeed = useRoomBoards(focus && !compact ? { ids: railIds } : null);

  // Picture-in-picture: just one game, the focused one or else the first.
  if (compact) {
    const id = focus ?? games[0]?.id;
    if (id) return <SessionScreen key={id} id={id} />;
    return (
      <div className="grid h-dvh place-items-center font-display text-xl">
        <Trans>No games right now</Trans>
      </div>
    );
  }

  if (focus) {
    return (
      <SessionScreen
        key={focus}
        id={focus}
        rail={(layout) => (
          <GamesRail
            layout={layout}
            title={t`Other games`}
            games={railFeed.boards?.games ?? []}
            meId={me.id}
            receivedAt={railFeed.receivedAt}
            offset={railFeed.offset}
            selectedId={focus}
            onSelect={select}
            onAll={toGrid}
          />
        )}
      />
    );
  }

  const filters = (
    <>
      {(someElsewhere || someTournament) && (
        <ToggleGroup
          type="single"
          value={whoOn}
          onValueChange={(v) => v && setWho(v as Who)}
          aria-label={t`Whose games`}
          className="flex gap-2"
        >
          <ToggleGroupItem value="all" className={CHIP}>
            <Trans>All</Trans>
          </ToggleGroupItem>
          {someElsewhere && (
            <ToggleGroupItem value="room" className={CHIP}>
              <Trans>In this room</Trans>
            </ToggleGroupItem>
          )}
          {someTournament && (
            <ToggleGroupItem value="tournament" className={CHIP}>
              <Trans>Tournament</Trans>
            </ToggleGroupItem>
          )}
        </ToggleGroup>
      )}
      {modes.length > 1 && (
        <ToggleGroup
          type="single"
          value={modeOn}
          onValueChange={(v) => v && setMode(v as ModeId | 'all')}
          aria-label={t`Mode`}
          className="flex gap-2"
        >
          <ToggleGroupItem value="all" className={CHIP}>
            <Trans>Every mode</Trans>
          </ToggleGroupItem>
          {modes.map((m) => (
            <ToggleGroupItem key={m} value={m} className={CHIP}>
              {t(modeInfo(m).label)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {(all.length >= SEARCH_FROM || query !== '') && (
        <SearchField value={query} onChange={setQuery} label={t`Find a player`} className="min-w-40 flex-1" />
      )}
    </>
  );

  return (
    <WatchGrid
      loading={index === null}
      noRoom={roomRef === null}
      games={games}
      live={all.filter((g) => g.status === 'active').length}
      filterKey={`${whoOn}|${modeOn}|${query}`}
      filters={filters}
      meId={me.id}
      tournament={tournament}
      onSelect={select}
    />
  );
}

const CHIP = 'min-h-8 shrink-0 px-2.5 py-1 text-xs';

function WatchGrid({
  loading,
  noRoom,
  games,
  live,
  filterKey,
  filters,
  meId,
  tournament,
  onSelect,
}: {
  loading: boolean;
  noRoom: boolean;
  /** Every game the filters let through, in Watch all order; only one page of them gets boards. */
  games: WatchIndexEntry[];
  live: number;
  filterKey: string;
  filters: ReactNode;
  meId: string;
  tournament?: string;
  onSelect: (game: WatchGame) => void;
}) {
  const { t } = useLingui();
  const [areaRef, area] = useElementSize<HTMLDivElement>();
  // The area's p-1 keeps glows and focus rings inside it.
  const width = area.width - 8;
  const height = area.height - 8;
  const perRow = Math.max(1, Math.floor((width + GAP) / (PAGE_BOARD + GAP)));
  const rowsFit = Math.max(1, Math.floor((height + GAP) / (PAGE_BOARD + MINI_ROWS_PX + GAP)));
  const pageSize = Math.min(PAGE_MAX, perRow * rowsFit);
  const pages = Math.max(1, Math.ceil(games.length / pageSize));
  const [wanted, setPage] = useState(0);
  // New filters start on the first page.
  const [pagedKey, setPagedKey] = useState(filterKey);
  if (pagedKey !== filterKey) {
    setPagedKey(filterKey);
    setPage(0);
  }
  const page = Math.min(wanted, pages - 1);
  const ids = games.slice(page * pageSize, (page + 1) * pageSize).map((g) => g.id);
  const feed: RoomBoardsFeed = useRoomBoards(area.width > 0 && ids.length > 0 ? { ids } : null);
  // Boards of games that ended and left the list stay out.
  const shown = (feed.boards?.games ?? []).filter((g) => ids.includes(g.id));
  const units = shown.reduce((n, g) => n + unitsOf(g), 0);
  const fit = gridFit(units, width, height, GAP);
  const rows = Math.ceil(units / fit.cols);
  const scrolls = rows * (fit.size + MINI_ROWS_PX) + (rows - 1) * GAP > height;

  let body: ReactNode;
  if (noRoom) {
    body = (
      <EmptyState
        illustration="key"
        title={msg`You're not in a room`}
        description={msg`Open or join a room in the lobby to see its games.`}
        action={<LobbyButton />}
      />
    );
  } else if (loading || (ids.length > 0 && !feed.boards)) {
    body = <Skeleton className="h-full min-h-40" />;
  } else if (games.length === 0) {
    body = (
      <EmptyState
        illustration="sleeping"
        title={msg`No games right now`}
        description={msg`Start one in the lobby!`}
        action={<LobbyButton />}
      />
    );
  } else if (fit.size > 0) {
    body = (
      <div
        className={cn('grid min-h-full justify-center gap-3', scrolls ? 'content-start' : 'content-center')}
        style={{ gridTemplateColumns: `repeat(${fit.cols}, ${fit.size}px)` }}
      >
        {shown.map((g) => {
          const wide = unitsOf(g) > 1 && fit.cols > 1;
          // Bughouse takes two columns when it can, otherwise shares one between its boards.
          const board = wide ? fit.size : (fit.size - 6) / unitsOf(g);
          return (
            <div key={g.id} className={cn('min-w-0', wide && 'col-span-2')}>
              <GameMini
                game={g}
                size={unitsOf(g) > 1 ? board : fit.size}
                meId={meId}
                receivedAt={feed.receivedAt}
                offset={feed.offset}
                onSelect={onSelect}
              />
            </div>
          );
        })}
      </div>
    );
  }

  const pageNo = page + 1;
  return (
    <div className="flex h-[calc(100dvh-var(--shell-top)-var(--shell-bottom)-0.5rem)] min-h-64 flex-col gap-3">
      <header className="flex h-12 shrink-0 items-center gap-2.5">
        <Tip label={tournament ? t`Back to the tournament` : t`Back to the lobby`}>
          <Button asChild variant="quiet" size="icon-sm" aria-label={tournament ? t`Back to the tournament` : t`Back to the lobby`}>
            {tournament ? (
              <Link to="/tournaments/$id" params={{ id: tournament }}>
                <ArrowLeftIcon />
              </Link>
            ) : (
              <Link to="/play">
                <ArrowLeftIcon />
              </Link>
            )}
          </Button>
        </Tip>
        <h1 className="arcade-title min-w-0 truncate text-xl">
          <Trans>Watch all</Trans>
        </h1>
        {live > 0 && (
          <Chip tint="pink" className="shrink-0">
            {t`${plural(live, { one: '# live', other: '# live' })}`}
          </Chip>
        )}
        <InfoHint title={msg`Watch all`}>
          <Trans>
            Every game in this room, live. Tap a board to watch it big; the others stay on the side. You can see every move but you can't
            play in them.
          </Trans>
        </InfoHint>
      </header>
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto px-1 pb-1 empty:hidden">{filters}</div>
      <div ref={areaRef} className={cn('min-h-0 flex-1 p-1', scrolls && 'overflow-y-auto')}>
        {body}
      </div>
      {pages > 1 && (
        <nav aria-label={t`Pages`} className="flex shrink-0 items-center justify-center gap-3">
          <Button variant="secondary" size="icon-sm" aria-label={t`Previous page`} disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeftIcon />
          </Button>
          <span className="arcade-label text-sm tabular-nums">
            <Trans>
              {pageNo} / {pages}
            </Trans>
          </span>
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label={t`Next page`}
            disabled={page >= pages - 1}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRightIcon />
          </Button>
        </nav>
      )}
    </div>
  );
}

function LobbyButton() {
  return (
    <Button asChild>
      <Link to="/play">
        <Trans>To the lobby</Trans>
      </Link>
    </Button>
  );
}
