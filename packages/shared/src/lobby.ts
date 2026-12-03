import type { ModeSetup, SessionSummary } from './sessions';
import type { PublicUser } from './users';

/** Most open challenges one person can have at a time. */
export const MAX_OPEN_CHALLENGES = 3;

export interface ChallengeView {
  id: string;
  from: PublicUser;
  /** Null for a challenge open to anyone in the room. */
  to: PublicUser | null;
  setup: ModeSetup;
  createdAt: number;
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
