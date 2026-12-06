import { useSubscription } from '@trpc/tanstack-react-query';
import { useEffect, useRef } from 'react';
import { playSound } from '@/lib/sound';
import { useTRPC } from '@/lib/trpc';
import { useAutoOpenSession } from '../session/openSession';

/**
 * Takes the viewer to their game as soon as the tournament pairs them. `next` is your current game in the
 * tournament (undefined until known). `currentSessionId` is the game on screen (null on the tournament page,
 * where a game already running on arrival gets a Play button instead of a jump).
 */
export function useFollowPairings(next: string | null | undefined, currentSessionId: string | null): void {
  const openSession = useAutoOpenSession();
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (next === undefined) return;
    const before = previous.current;
    previous.current = next;
    if (next === null || next === currentSessionId || next === before) return;
    if (before === undefined && currentSessionId === null) return;
    void openSession(next).then((opened) => {
      if (opened) playSound('notify');
    });
  }, [next, currentSessionId, openSession]);
}

/**
 * For the session screen after a tournament game: jumps into the next pairing. Follows only your own part
 * of the tournament (`myGame`), which changes when you're paired, not on every result.
 */
export function TournamentFollower({ tournamentId, currentSessionId }: { tournamentId: string; currentSessionId: string }) {
  const trpc = useTRPC();
  const mine = useSubscription(trpc.tournaments.myGame.subscriptionOptions({ id: tournamentId }));
  useFollowPairings(mine.data ? mine.data.sessionId : undefined, currentSessionId);
  return null;
}
