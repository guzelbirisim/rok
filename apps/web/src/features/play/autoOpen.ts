import type { SessionSummary } from '@chessdc/shared';

/**
 * The game to jump into after a room snapshot, if any: an active session with the user in a seat
 * that wasn't live in the previous snapshot of the same room, and isn't already on screen.
 * `previouslyLive` is null for the first snapshot of a room: arriving never triggers a jump.
 */
export function gameToOpen(
  live: readonly Pick<SessionSummary, 'id' | 'status' | 'seats'>[],
  userId: string,
  previouslyLive: ReadonlySet<string> | null,
  pathname: string,
): string | null {
  if (previouslyLive === null) return null;
  const fresh = live.find(
    (g) => g.status === 'active' && !previouslyLive.has(g.id) && pathname !== `/s/${g.id}` && g.seats.some((s) => s.user?.id === userId),
  );
  return fresh?.id ?? null;
}
