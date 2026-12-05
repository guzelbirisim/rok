import { useLingui } from '@lingui/react/macro';
import type { WatchGame } from '@rok/shared';
import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useUser } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { useRoom } from '../room/RoomProvider';
import { GamesRail } from './GamesRail';
import { watchSearch } from './search';
import { useRoomBoards } from './useRoomBoards';
import { sortGames } from './watchGames';

/** Most minis shown beside your own game. */
const MAX_BESIDE = 4;

/**
 * The room's other live games as minis in the game screen's left column (wide screens only, and only
 * with "Show other games while I play" on). Tapping one opens Watch all focused on it.
 */
export function OtherGames({ currentId }: { currentId: string }) {
  const { t } = useLingui();
  const show = useSettings((s) => s.showOtherGames);
  const feed = useRoomBoards(show);
  const me = useUser();
  const openGame = useOpenGame();
  const navigate = useNavigate();
  const room = useRoom().ref;
  const members = useRoomMemberIds();
  const games = useMemo(
    () =>
      sortGames(
        (feed.boards?.games ?? []).filter((g) => g.id !== currentId && g.status === 'active'),
        me.id,
        members,
      ),
    [feed.boards, currentId, me.id, members],
  );
  if (!show || games.length === 0) return null;
  return (
    <GamesRail
      layout="column"
      title={t`Other games`}
      games={games.slice(0, MAX_BESIDE)}
      meId={me.id}
      receivedAt={feed.receivedAt}
      offset={feed.offset}
      onSelect={openGame}
      onAll={() => void navigate({ to: '/watch', search: watchSearch(room) })}
    />
  );
}

/** Ids of everyone in the room right now. */
export function useRoomMemberIds(): ReadonlySet<string> {
  const members = useRoom().snapshot?.members;
  return useMemo(() => new Set((members ?? []).map((m) => m.id)), [members]);
}

/** Opens a mini's game: your own goes back to its screen, anyone else's opens big in Watch all. */
export function useOpenGame(): (game: WatchGame) => void {
  const navigate = useNavigate();
  const me = useUser();
  const room = useRoom().ref;
  return (game) => {
    if (game.seats.some((s) => s.user?.id === me.id)) void navigate({ to: '/s/$id', params: { id: game.id } });
    else void navigate({ to: '/watch', search: watchSearch(room, { focus: game.id }) });
  };
}
