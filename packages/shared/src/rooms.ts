import { z } from 'zod';
import type { RoomExperiments } from './experiments';
import type { RoomRef } from './roomIds';
import type { ServerInfo } from './server';
import type { ModeId } from './sessions';
import type { PublicUser } from './users';

export { type RoomRef, roomIdOf } from './roomIds';

export const roomRefSchema = z.discriminatedUnion('kind', [
  // Discord's instance ids look like `i-1234-gc-5678-9012`. Only letters, digits and dashes: the id goes into a
  // Discord API path, where `.` or `..` would point somewhere else.
  z.object({ kind: z.literal('discord'), instanceId: z.string().regex(/^[A-Za-z0-9-]{1,100}$/) }),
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

/**
 * Most people listed in `RoomSnapshot.members`: avatars and quick lookups. The full room, with search, is the
 * `lobby.people` feed, so a snapshot stays small however many people are in.
 */
export const ROOM_MEMBERS_PREVIEW = 12;

export interface RoomSnapshot {
  roomId: string;
  /**
   * The lasting group the room belongs to: its Discord server, else its Discord channel, else the
   * room itself (website rooms). Tournaments belong to it, so every Activity launch there sees them.
   */
  communityId: string;
  kind: RoomRef['kind'];
  /** Up to ROOM_MEMBERS_PREVIEW people in the room, longest here first; `memberCount` counts everyone. */
  members: PublicUser[];
  /** Everyone in the room right now. */
  memberCount: number;
  /** This room's experiment variants and surveys (`assignRoom`): the same for everyone in it. */
  experiments: RoomExperiments;
  sections: Partial<RoomSections>;
  /** Version and drain state of the server; the same in every room. */
  server: ServerInfo;
}

/** What someone in the room is up to, worked out by the server from the room's games and tables. */
export type PersonStatus = { kind: 'free' } | { kind: 'playing'; mode: ModeId } | { kind: 'table'; mode: ModeId };

/** Why someone is pinned at the top of your list. */
export type PersonNote = 'challengedYou' | 'challengedByYou' | 'withYou' | 'recent';

export interface PersonRow {
  user: PublicUser;
  status: PersonStatus;
  note: PersonNote | null;
}

export type PeopleFilter = 'free' | 'playing' | 'all';

export const peopleInputSchema = z.object({
  filter: z.enum(['free', 'playing', 'all']),
  /** Part of a name; empty lists everyone. */
  query: z.string().trim().max(40),
  limit: z.number().int().min(1).max(200),
});
export type PeopleInput = z.infer<typeof peopleInputSchema>;

/** One window of the room's people, for the viewer (`lobby.people`). */
export interface PeoplePage {
  /** People that matter to you (games and challenges with you, recent opponents), whatever the filter. */
  pinned: PersonRow[];
  /** Everyone else matching the filter and query, in the order they came in; at most `limit`. */
  rows: PersonRow[];
  /** How many match the filter and query besides the pinned ones; more than `rows.length` means "Show more". */
  matching: number;
  /** Everyone in the room except you, by status. */
  counts: { free: number; playing: number; all: number };
}
