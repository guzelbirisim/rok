import { useEffect } from 'react';
import { isDiscord } from '@/lib/discord';
import { FriendsOnline } from '../friends/FriendsOnline';
import { FindOpponent } from '../hub/FindOpponent';
import { PlayTabs } from '../hub/PlayTabs';
import { isModeId } from '../modes/registry';
import { useRoom } from '../room/RoomProvider';
import { useWebRoom } from '../room/store';
import { OpenArenaCard } from '../tournaments/OpenArenaCard';
import { Lobby } from './Lobby';
import { RoomGate } from './RoomGate';
import { SoloTiles } from './SoloTiles';
import { type PlaySearch, parseRoomCode, pickMode } from './search';

/**
 * /play: every way into a game. With friends in the room their lobby comes first; otherwise finding an opponent
 * and the Open Arena do, and the room is where to invite someone.
 */
export function PlayPage({ search }: { search: PlaySearch }) {
  const { ref, snapshot } = useRoom();
  const open = useWebRoom((s) => s.open);

  // Invite links carry the room. The picked mode lives in ?mode= (home tiles link to it), so room
  // snapshots, reloads and room changes never reset it.
  useEffect(() => {
    const code = search.room ? parseRoomCode(search.room) : null;
    if (code && !isDiscord) open(code);
  }, [search.room, open]);
  const mode = pickMode(search.mode, isModeId, 'standard');
  const company = (snapshot?.memberCount ?? 0) > 1;

  const anyone = (
    <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
      <FindOpponent />
      <div className="flex min-w-0 flex-col gap-4">
        <OpenArenaCard />
        <FriendsOnline />
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-5 pt-1">
      <PlayTabs />
      {!company && anyone}
      {ref ? <Lobby room={ref} mode={mode} /> : <RoomGate />}
      {company && anyone}
      <SoloTiles />
    </div>
  );
}
