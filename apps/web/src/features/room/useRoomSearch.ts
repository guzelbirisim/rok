import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { isDiscord } from '@/lib/discord';
import { parseRoomCode } from '../play/search';
import { useWebRoom } from './store';

/**
 * Website rooms ride in the URL: `?room=` opens the room on arrival, and the open room stays in the
 * address bar of `to` (other search params kept), so reloading or sharing the page lands in the same room.
 */
export function useRoomSearch(room: string | undefined, to: '/tournaments' | '/watch'): void {
  const open = useWebRoom((s) => s.open);
  const code = useWebRoom((s) => s.code);
  const navigate = useNavigate();
  useEffect(() => {
    const parsed = room ? parseRoomCode(room) : null;
    if (parsed && !isDiscord) open(parsed);
  }, [room, open]);
  useEffect(() => {
    if (code && code !== room) void navigate({ to, search: (s) => ({ ...s, room: code }), replace: true });
  }, [code, room, to, navigate]);
}
