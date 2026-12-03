import type { TournamentView } from '@chessdc/shared';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useCallback, useState } from 'react';
import { useTRPC } from '@/lib/trpc';

export interface TournamentFeed {
  view: TournamentView | null;
  /** Server time minus device time when the view arrived, for countdowns. */
  skew: number;
  error: string | null;
}

/** Follows one tournament: a full view on every change. */
export function useTournamentFeed(id: string): TournamentFeed {
  const trpc = useTRPC();
  const [state, setState] = useState<{ view: TournamentView | null; skew: number }>({ view: null, skew: 0 });
  const onData = useCallback((view: TournamentView) => setState({ view, skew: view.serverNow - Date.now() }), []);
  const sub = useSubscription(trpc.tournaments.watch.subscriptionOptions({ id }, { onData }));
  return { view: state.view?.id === id ? state.view : null, skew: state.skew, error: sub.error?.message ?? null };
}
