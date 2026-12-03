import type { SessionView } from '@chessdc/shared';

/**
 * Command replies and the subscription race, and presence changes don't bump `rev`, so full views
 * are ordered by the server's projection sequence: an incoming view older than the current one is
 * dropped; an equal one replaces it (same change, fresher clock sample).
 */
export function isOlderView(incoming: Pick<SessionView, 'seq'>, current: Pick<SessionView, 'seq'>): boolean {
  return incoming.seq < current.seq;
}
