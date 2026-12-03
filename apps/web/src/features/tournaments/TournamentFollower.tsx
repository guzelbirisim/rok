import type { TournamentView } from '@chessdc/shared';
import { useEffect, useRef } from 'react';
import { playSound } from '@/lib/sound';
import { useAutoOpenSession } from '../session/openSession';
import { useTournamentFeed } from './useTournamentFeed';

/**
 * Takes the viewer to their game as soon as the tournament pairs them. `currentSessionId` is the
 * game on screen (null on the tournament page, where a game already running on arrival gets a Play
 * button instead of a jump).
 */
export function useFollowPairings(view: TournamentView | null, currentSessionId: string | null): void {
  const openSession = useAutoOpenSession();
  const previous = useRef<string | null | undefined>(undefined);
  const loaded = view !== null;
  const next = view?.you?.sessionId ?? null;
  useEffect(() => {
    if (!loaded) return;
    const before = previous.current;
    previous.current = next;
    if (next === null || next === currentSessionId || next === before) return;
    if (before === undefined && currentSessionId === null) return;
    void openSession(next).then((opened) => {
      if (opened) playSound('notify');
    });
  }, [loaded, next, currentSessionId, openSession]);
}

/** For the session screen after a tournament game: follows the tournament and jumps into the next pairing. */
export function TournamentFollower({ tournamentId, currentSessionId }: { tournamentId: string; currentSessionId: string }) {
  const { view } = useTournamentFeed(tournamentId);
  useFollowPairings(view, currentSessionId);
  return null;
}
