import type { LobbySection } from '@rok/shared';

/**
 * A Discord DM where nobody else has Rok open, like the DM with the Rok app itself: nobody can join there, so the
 * lobby leads with solo play instead of an empty room. A DM or group DM with friends in it gets the usual lobby, and
 * so does a DM with a challenge or table of yours still open (it needs a way to cancel it).
 */
export function isAloneInDm(inDm: boolean, memberCount: number, lobby: LobbySection): boolean {
  return inDm && memberCount <= 1 && lobby.challenges.length === 0 && lobby.counts.tables === 0;
}
