import { useEffect } from 'react';
import { isDiscord } from '@/lib/discord';
import { isModeId } from '../modes/registry';
import { useRoom } from '../room/RoomProvider';
import { useWebRoom } from '../room/store';
import { Lobby } from './Lobby';
import { RoomGate } from './RoomGate';
import { type PlaySearch, parseRoomCode, pickMode } from './search';

/** /play: the room lobby, or a way into a room on the website. */
export function PlayPage({ search }: { search: PlaySearch }) {
  const { ref } = useRoom();
  const open = useWebRoom((s) => s.open);

  // Invite links carry the room. The picked mode lives in ?mode= (home tiles link to it), so room
  // snapshots, reloads and room changes never reset it.
  useEffect(() => {
    const code = search.room ? parseRoomCode(search.room) : null;
    if (code && !isDiscord) open(code);
  }, [search.room, open]);
  const mode = pickMode(search.mode, isModeId, 'standard');

  return ref ? <Lobby room={ref} mode={mode} /> : <RoomGate />;
}
