import type { SessionResult } from '@rok/shared';
import { SIMUL_HOST_TEAM } from '@rok/shared';

/** A finished session as achievements read it: from the 'session.finished' event or a stored row. */
export interface PlayedSession {
  mode: string;
  roomId: string | null;
  seats: { team: string; user: { id: string } | null }[];
  result: SessionResult;
}

/** What one finished session adds to a player's game counts. */
export interface SessionFacts {
  won: boolean;
  /** The mode family it counts for in "win in different modes". */
  family: string;
  team: boolean;
  chaosSurvived: boolean;
  discord: boolean;
  simulHost: boolean;
}

/** Chaos duels and Chaos free-for-all are one mode for "win in different modes". */
export function modeFamily(mode: string): string {
  return mode === 'chaosffa' ? 'chaos' : mode;
}

/** Room ids of Discord Activity rooms (`roomIdOf`); website rooms start with `w:`. */
const DISCORD_ROOM = 'd:';

/** The player's facts from one session, or null if they didn't play in it or it was aborted. */
export function sessionFacts(session: PlayedSession, userId: string): SessionFacts | null {
  if (session.result.kind === 'aborted') return null;
  const mine = session.seats.filter((s) => s.user?.id === userId);
  if (mine.length === 0) return null;
  const teams = new Set(mine.map((s) => s.team));
  const won = session.result.kind === 'win' && session.result.winners.some((w) => teams.has(w));
  const lost = session.result.kind === 'win' && !won;
  const people = new Set(session.seats.flatMap((s) => (s.user ? [s.user.id] : [])));
  return {
    won,
    family: modeFamily(session.mode),
    // Someone else on one of my teams; playing two seats of one team alone (2v1) is not a team game.
    team: session.seats.some((s) => s.user && s.user.id !== userId && teams.has(s.team)),
    chaosSurvived: modeFamily(session.mode) === 'chaos' && !lost,
    discord: session.roomId?.startsWith(DISCORD_ROOM) === true && people.size > 1,
    simulHost: session.mode === 'simul' && teams.has(SIMUL_HOST_TEAM),
  };
}
