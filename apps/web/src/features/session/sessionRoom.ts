import type { RoomRef } from '@chessdc/shared';

/** The room a session belongs to, from its room id (the inverse of shared `roomIdOf`). */
export function roomRefOfId(roomId: string | null): RoomRef | null {
  if (!roomId) return null;
  if (roomId.startsWith('w:')) return { kind: 'web', code: roomId.slice(2) };
  if (roomId.startsWith('d:')) return { kind: 'discord', instanceId: roomId.slice(2) };
  return null;
}

export type TableRoomState = 'here' | 'joining' | 'elsewhere';

/**
 * Whether the viewer can act at a table in `tableRoomId` (sitting needs presence in that room).
 * 'joining': the room is being entered (website rooms open by themselves). 'elsewhere': a Discord
 * table in another Activity, which this tab can't enter.
 */
export function tableRoomState(tableRoomId: string | null, presentRoomId: string | null, isDiscord: boolean): TableRoomState {
  if (!tableRoomId || tableRoomId === presentRoomId) return 'here';
  const ref = roomRefOfId(tableRoomId);
  return ref?.kind === 'web' && !isDiscord ? 'joining' : 'elsewhere';
}
