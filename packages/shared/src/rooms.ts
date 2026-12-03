import { z } from 'zod';
import type { RoomRef } from './roomIds';
import type { PublicUser } from './users';

export { type RoomRef, roomIdOf } from './roomIds';

export const roomRefSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('discord'), instanceId: z.string().min(1).max(200) }),
  z.object({ kind: z.literal('web'), code: z.string().regex(/^[A-Za-z0-9]{4,16}$/) }),
]) satisfies z.ZodType<RoomRef>;

/**
 * Feature-owned parts of a room snapshot. Each feature adds its section by augmenting this
 * interface in its own shared file and registering a provider on the server's RoomService:
 *
 *   declare module './rooms' { interface RoomSections { tournaments: TournamentSummary[] } }
 */
// biome-ignore lint/suspicious/noEmptyInterface: augmented by features
export interface RoomSections {}

export interface RoomSnapshot {
  roomId: string;
  kind: RoomRef['kind'];
  members: PublicUser[];
  sections: Partial<RoomSections>;
}
