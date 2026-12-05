import { msg } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import type { WatchGame } from '@rok/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { LayoutGridIcon } from 'lucide-react';
import { type ReactNode, useMemo } from 'react';
import { useElementSize } from '@/lib/useElementSize';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { useRoom } from '../room/RoomProvider';
import { GameMini } from './GameMini';
import { useRoomMemberIds } from './OtherGames';
import { watchSearch } from './search';
import { useRoomBoards } from './useRoomBoards';
import { sortGames, unitsOf } from './watchGames';

const GAP = 12;
/** Board edge the grid aims for; columns are added while boards stay at least this big. */
const TARGET_BOARD = 130;

/** The tournament page's Watch tab: every live game of this tournament as mini boards. */
export function TournamentWatch({ tournamentId, inRoom }: { tournamentId: string; inRoom: boolean }) {
  const feed = useRoomBoards(inRoom);
  const me = useUser();
  const members = useRoomMemberIds();
  const navigate = useNavigate();
  const room = useRoom().ref;
  const [gridRef, grid] = useElementSize<HTMLDivElement>();
  const games = useMemo(
    () =>
      sortGames(
        (feed.boards?.games ?? []).filter((g) => g.tournamentId === tournamentId),
        me.id,
        members,
      ),
    [feed.boards, tournamentId, me.id, members],
  );
  const cols = Math.max(1, Math.floor((grid.width + GAP) / (TARGET_BOARD + GAP)));
  const size = Math.floor((grid.width - GAP * (cols - 1)) / cols);
  const select = (game: WatchGame) => {
    if (game.seats.some((s) => s.user?.id === me.id)) void navigate({ to: '/s/$id', params: { id: game.id } });
    else void navigate({ to: '/watch', search: watchSearch(room, { focus: game.id, tournament: tournamentId }) });
  };

  let body: ReactNode;
  if (!inRoom)
    body = (
      <EmptyState illustration="key" title={msg`Join the tournament's room`} description={msg`Its games show up here once you're in it.`} />
    );
  else if (!feed.boards) body = <Skeleton className="h-40" />;
  else if (games.length === 0)
    body = (
      <EmptyState
        illustration="sleeping"
        title={msg`No games right now`}
        description={msg`They show up here as they start.`}
        className="py-6"
      />
    );
  else
    body = (
      <div className="grid items-start gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {size > 0 &&
          games.map((g) => {
            const span = Math.min(cols, unitsOf(g));
            const board = span > 1 ? size : (size - 6) / unitsOf(g);
            return (
              <div key={g.id} style={{ gridColumn: `span ${span}` }}>
                <GameMini
                  game={g}
                  size={unitsOf(g) > 1 ? board : size}
                  meId={me.id}
                  receivedAt={feed.receivedAt}
                  offset={feed.offset}
                  onSelect={select}
                />
              </div>
            );
          })}
      </div>
    );

  return (
    <Panel className="flex flex-col gap-3 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="arcade-label text-sm text-accent">
          <Trans>Live games</Trans>
        </h2>
        {games.length > 0 && (
          <Button asChild size="sm" variant="accent">
            <Link to="/watch" search={watchSearch(room, { tournament: tournamentId })}>
              <LayoutGridIcon /> <Trans>Watch all</Trans>
            </Link>
          </Button>
        )}
      </div>
      <div ref={gridRef}>{body}</div>
    </Panel>
  );
}
