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

/** The room's 'lobby' section: what people can join or watch. */
export interface LobbySection {
  challenges: ChallengeView[];
  /** Waiting sessions with open seats. */
  tables: SessionSummary[];
  /** Sessions being played right now. */
  live: SessionSummary[];
}

declare module './rooms' {
  interface RoomSections {
    lobby: LobbySection;
  }
}
