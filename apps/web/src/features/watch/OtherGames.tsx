import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { WatchGame } from '@rok/shared';
import { useNavigate } from '@tanstack/react-router';
import { EyeIcon } from 'lucide-react';
import { track } from '@/lib/telemetry';
import { useUser } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { useRoom } from '../room/RoomProvider';
import { GamesRail } from './GamesRail';
import { watchSearch } from './search';
import { useRoomBoards } from './useRoomBoards';

/** Most minis shown beside your own game. */
const MAX_BESIDE = 4;

/** "Show other games while I play", from the rail's own buttons or Settings; remembered on this device. */
function setShowOtherGames(on: boolean) {
  useSettings.getState().set({ showOtherGames: on });
  track('setting', { key: 'showOtherGames', value: on });
}

/**
 * The room's other live games as minis in the game screen's left column (wide screens only), with a
 * button to hide them. Hidden, the minis' feed stays closed and only a small "Show" button remains,
 * counted from the room's lobby (which this screen gets anyway). Tapping a mini opens Watch all on it.
 */
export function OtherGames({ currentId }: { currentId: string }) {
  const show = useSettings((s) => s.showOtherGames);
  return show ? <OtherGamesRail currentId={currentId} /> : <ShowOtherGames />;
}

function OtherGamesRail({ currentId }: { currentId: string }) {
  const { t } = useLingui();
  // One more than shown: your own game, first in the feed's order, drops out.
  const feed = useRoomBoards({ limit: MAX_BESIDE + 1 });
  const me = useUser();
  const openGame = useOpenGame();
  const navigate = useNavigate();
  const room = useRoom().ref;
  const games = (feed.boards?.games ?? []).filter((g) => g.id !== currentId && g.status === 'active');
  if (games.length === 0) return null;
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
      onHide={() => setShowOtherGames(false)}
    />
  );
}

function ShowOtherGames() {
  const { t } = useLingui();
  const counts = useRoom().snapshot?.sections.lobby?.counts;
  // The room's live games besides this one (the lobby counts every game, yours included).
  const count = Math.max(0, (counts?.live ?? 0) - 1);
  if (count === 0) return null;
  return (
    <Button size="sm" variant="quiet" className="mt-auto self-start" onClick={() => setShowOtherGames(true)}>
      <EyeIcon /> {t`${plural(count, { one: 'Show # other game', other: 'Show # other games' })}`}
    </Button>
  );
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
