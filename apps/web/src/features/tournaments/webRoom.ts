import { roomIdOf } from '@chessdc/shared';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { isDiscord } from '@/lib/discord';
import { parseRoomCode } from '../play/search';
import { useRoom } from '../room/RoomProvider';
import { useWebRoom } from '../room/store';
import { roomStanding } from './format';

/** Website rooms ride in the URL: `?room=` opens the room on arrival, and the open room stays in the address bar. */
export function useRoomSearch(room: string | undefined): void {
  const open = useWebRoom((s) => s.open);
  const code = useWebRoom((s) => s.code);
  const navigate = useNavigate();
  useEffect(() => {
    const parsed = room ? parseRoomCode(room) : null;
    if (parsed && !isDiscord) open(parsed);
  }, [room, open]);
  useEffect(() => {
    if (code && code !== room) void navigate({ to: '/tournaments', search: { room: code }, replace: true });
  }, [code, room, navigate]);
}

export interface TournamentRoom {
  /** This tab is in the tournament's room and its snapshot has arrived, so joining works. */
  ready: boolean;
  /** This tab is in a different room. `switchTo` enters the tournament's room; null inside Discord, where that isn't possible. */
  elsewhere: { switchTo: (() => void) | null } | null;
}

/**
 * Where this tab stands relative to a tournament's room. A website tab that isn't in any room enters
 * the linked tournament's room by itself; one that is in another room gets an explicit switch.
 */
export function useTournamentRoom(roomId: string | undefined): TournamentRoom {
  const { ref, snapshot } = useRoom();
  const open = useWebRoom((s) => s.open);
  const code = useWebRoom((s) => s.code);
  const standing = roomId ? roomStanding(roomId, ref ? roomIdOf(ref) : null, snapshot?.roomId ?? null, isDiscord) : null;
  const linked = standing?.switchCode ?? null;
  useEffect(() => {
    if (!code && linked) open(linked);
  }, [linked, code, open]);
  if (!standing) return { ready: false, elsewhere: null };
  return {
    ready: standing.ready,
    elsewhere: standing.elsewhere ? { switchTo: linked ? () => open(linked) : null } : null,
  };
}
