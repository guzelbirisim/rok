/** A room is where people meet: one Discord Activity instance, or a website room code. */
export type RoomRef = { kind: 'discord'; instanceId: string } | { kind: 'web'; code: string };

/**
 * Server-side room id. Lives apart from the zod schemas (rooms.ts) so the web app's first screen can
 * use it without loading zod.
 */
export function roomIdOf(ref: RoomRef): string {
  return ref.kind === 'discord' ? `d:${ref.instanceId}` : `w:${ref.code}`;
}
