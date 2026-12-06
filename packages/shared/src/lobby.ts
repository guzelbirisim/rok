import type { ModeSetup, SessionSummary } from './sessions';
import type { PublicUser } from './users';

/** Most open challenges one person can have at a time. */
export const MAX_OPEN_CHALLENGES = 3;

/** How long a challenge stays open before it expires. */
export const CHALLENGE_TTL_MS = 2 * 60_000;

export interface ChallengeView {
  id: string;
  from: PublicUser;
  /** Null for a challenge open to anyone in the room. */
  to: PublicUser | null;
  setup: ModeSetup;
  createdAt: number;
  /** Server time when it expires (createdAt + CHALLENGE_TTL_MS). */
  expiresAt: number;
}

/** Most open challenges, tables and live games a room snapshot lists; the counts say how many there are. */
export const LOBBY_LIST_MAX = { openChallenges: 10, tables: 10, live: 8 } as const;

/**
 * The room's 'lobby' section: what people can join or watch. Lists are capped (LOBBY_LIST_MAX) and always
 * include what involves you: challenges to and from you, your table and your games.
 */
export interface LobbySection {
  /** Yours, the ones to you, and the newest open ones. */
  challenges: ChallengeView[];
  /** Waiting sessions with open seats, oldest first. */
  tables: SessionSummary[];
  /** Sessions being played right now: yours first, then the newest. */
  live: SessionSummary[];
  /** How many there are in the room, listed or not. */
  counts: { openChallenges: number; tables: number; live: number };
}

declare module './rooms' {
  interface RoomSections {
    lobby: LobbySection;
  }
}
