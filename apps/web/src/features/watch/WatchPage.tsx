import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { WatchGame } from '@rok/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import { type ReactNode, useEffect, useMemo } from 'react';
import { track } from '@/lib/telemetry';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { EmptyState } from '@/ui/kit/EmptyState';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { useRoom } from '../room/RoomProvider';
import { useRoomSearch } from '../room/useRoomSearch';
import { SessionScreen } from '../session/SessionScreen';
import { GameMini } from './GameMini';
import { GamesRail } from './GamesRail';
import { useRoomMemberIds } from './OtherGames';
import { watchSearch } from './search';
import { type RoomBoardsFeed, useRoomBoards } from './useRoomBoards';
import { gridFit, MINI_ROWS_PX, sortGames, unitsOf } from './watchGames';

const GAP = 12;

/**
 * /watch: every live game in the room as mini boards. Tap one to focus it: it opens big (the normal
 * spectator screen) with the others as a rail; Back returns to the grid. `tournament` narrows it to
 * one tournament's games.
 */
export function WatchPage({ focus, tournament, room }: { focus?: string; tournament?: string; room?: string }) {
  const { t } = useLingui();
  useRoomSearch(room, '/watch');
  const feed = useRoomBoards();
  const me = useUser();
  const members = useRoomMemberIds();
  const compact = useIsCompact();
  const navigate = useNavigate();
  const roomRef = useRoom().ref;
  const games = useMemo(
    () =>
      sortGames(
        (feed.boards?.games ?? []).filter((g) => !tournament || g.tournamentId === tournament),
        me.id,
        members,
      ),
    [feed.boards, tournament, me.id, members],
  );
  useEffect(() => track('watch_all', { action: 'opened' }), []);
  const toGrid = () => void navigate({ to: '/watch', search: watchSearch(roomRef, tournament ? { tournament } : {}) });
  const select = (game: WatchGame) => {
    if (game.seats.some((s) => s.user?.id === me.id)) void navigate({ to: '/s/$id', params: { id: game.id } });
    else {
      track('watch_all', { action: 'focused' });
      void navigate({ to: '/watch', search: watchSearch(roomRef, { focus: game.id, ...(tournament && { tournament }) }) });
    }
  };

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
    const others = games.filter((g) => g.id !== focus);
    return (
      <SessionScreen
        key={focus}
        id={focus}
        rail={(layout) => (
          <GamesRail
            layout={layout}
            title={t`Other games`}
            games={others}
            meId={me.id}
            receivedAt={feed.receivedAt}
            offset={feed.offset}
            selectedId={focus}
            onSelect={select}
            onAll={toGrid}
          />
        )}
      />
    );
  }

  return <WatchGrid feed={feed} games={games} meId={me.id} tournament={tournament} onSelect={select} />;
}

function WatchGrid({
  feed,
  games,
  meId,
  tournament,
  onSelect,
}: {
  feed: RoomBoardsFeed;
  games: WatchGame[];
  meId: string;
  tournament?: string;
  onSelect: (game: WatchGame) => void;
}) {
  const { t } = useLingui();
  const [areaRef, area] = useElementSize<HTMLDivElement>();
  const units = games.reduce((n, g) => n + unitsOf(g), 0);
  // The area's p-1 keeps glows and focus rings inside it.
  const fit = gridFit(units, area.width - 8, area.height - 8, GAP);
  const live = games.filter((g) => g.status === 'active').length;
  const rows = Math.ceil(units / fit.cols);
  const scrolls = rows * (fit.size + MINI_ROWS_PX) + (rows - 1) * GAP > area.height - 8;

  let body: ReactNode;
  if (feed.noRoom) {
    body = (
      <EmptyState
        illustration="key"
        title={msg`You're not in a room`}
        description={msg`Open or join a room in the lobby to see its games.`}
        action={<LobbyButton />}
      />
    );
  } else if (!feed.boards) {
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
        {games.map((g) => {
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
      <div ref={areaRef} className={cn('min-h-0 flex-1 p-1', scrolls && 'overflow-y-auto')}>
        {body}
      </div>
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
