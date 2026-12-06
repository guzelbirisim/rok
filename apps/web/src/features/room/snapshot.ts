import type { RoomSnapshot } from '@rok/shared';
import { BUILD_VERSION, isOtherBuild } from '@/lib/buildInfo';

/**
 * What came in as a room snapshot: one this page can show, or why not. 'build': the server runs another build
 * (the page reloads into it). 'shape': it isn't shaped the way this build expects (a server from another
 * build that didn't say so, or a broken reply), so showing it could break the page.
 */
export type ReadSnapshot = { ok: true; snapshot: RoomSnapshot } | { ok: false; reason: 'build' | 'shape' };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isUser = (v: unknown) => isObject(v) && typeof v.id === 'string' && typeof v.name === 'string';
const isList = (v: unknown, item: (x: unknown) => boolean) => Array.isArray(v) && v.every(item);

/**
 * Checks a room snapshot before the page uses it: the fields every screen reads, the sections' lists, and the
 * server build it came from. Hand-written rather than zod: this runs in the app shell, which stays zod-free.
 */
export function readRoomSnapshot(data: unknown, pageVersion: string = BUILD_VERSION): ReadSnapshot {
  if (!isObject(data) || !isObject(data.server) || typeof data.server.version !== 'string') return { ok: false, reason: 'shape' };
  if (isOtherBuild(data.server.version, pageVersion)) return { ok: false, reason: 'build' };
  const { sections } = data;
  const fine =
    typeof data.roomId === 'string' &&
    typeof data.communityId === 'string' &&
    (data.kind === 'discord' || data.kind === 'web') &&
    isList(data.members, isUser) &&
    typeof data.memberCount === 'number' &&
    isObject(data.experiments) &&
    isObject(sections) &&
    (sections.lobby === undefined ||
      (isObject(sections.lobby) &&
        isList(sections.lobby.challenges, isObject) &&
        isList(sections.lobby.tables, isObject) &&
        isList(sections.lobby.live, isObject) &&
        isObject(sections.lobby.counts))) &&
    (sections.tournaments === undefined || isList(sections.tournaments, (t) => isObject(t) && typeof t.playerCount === 'number'));
  // Checked field by field above: the cast only names the type.
  return fine ? { ok: true, snapshot: data as unknown as RoomSnapshot } : { ok: false, reason: 'shape' };
}
