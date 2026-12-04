import type { RoomRef } from '@rok/shared';

/** /watch?focus=<session id>&tournament=<tournament id>&room=<website room code> */
export interface WatchSearch {
  /** The game shown big, the others as a rail. */
  focus?: string;
  /** Only this tournament's games. */
  tournament?: string;
  /** Website room, so a reload or a shared link lands in the same room (see useRoomSearch). */
  room?: string;
}

/** Route `validateSearch`: keeps short string params, drops anything else. */
export function parseWatchSearch(search: Record<string, unknown>): WatchSearch {
  const parsed: WatchSearch = {};
  for (const key of ['focus', 'tournament', 'room'] as const) {
    const v = search[key];
    if (typeof v === 'string' && v.length > 0 && v.length <= 32) parsed[key] = v;
  }
  return parsed;
}

/** Search for a link to /watch: `view` plus the website room's code (Discord rooms need none). */
export function watchSearch(room: RoomRef | null, view: Omit<WatchSearch, 'room'> = {}): WatchSearch {
  return room?.kind === 'web' ? { ...view, room: room.code } : view;
}
