import { z } from 'zod';
import type { RoomExperiments } from './experiments';
import type { RoomRef } from './roomIds';
import type { ServerInfo } from './server';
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
  /**
   * The lasting group the room belongs to: its Discord server, else its Discord channel, else the
   * room itself (website rooms). Tournaments belong to it, so every Activity launch there sees them.
   */
  communityId: string;
  kind: RoomRef['kind'];
  members: PublicUser[];
  /** This room's experiment variants and surveys (`assignRoom`): the same for everyone in it. */
  experiments: RoomExperiments;
  sections: Partial<RoomSections>;
  /** Version and drain state of the server; the same in every room. */
  server: ServerInfo;
}
