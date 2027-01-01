import type { HubView } from '@rok/shared';
import { useSubscription } from '@trpc/tanstack-react-query';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { useSession } from '@/stores/session';

export interface HubState {
  /** Null until the first view arrives (and while signed out). */
  hub: HubView | null;
  /** Server time minus device time, for countdowns. */
  skew: number;
}

const NO_HUB: HubState = { hub: null, skew: 0 };
const HubContext = createContext<HubState>(NO_HUB);

/**
 * Holds one `hub.watch` open while signed in, in a room or not: it makes the player online for everyone else, and
 * brings their search, game, challenges and the Open Arena to every screen.
 */
export function HubProvider({ children }: { children: ReactNode }) {
  const userId = useSession((s) => (s.status === 'signedIn' ? (s.user?.id ?? null) : null));
  const [state, setState] = useState<HubState>(NO_HUB);
  // Someone else's hub never shows after signing out or switching accounts.
  useEffect(() => {
    if (!userId) setState(NO_HUB);
  }, [userId]);
  return (
    <HubContext value={state}>
      {userId && <HubFeed key={userId} onView={setState} />}
      {children}
    </HubContext>
  );
}

function HubFeed({ onView }: { onView: (state: HubState) => void }) {
  const trpc = useTRPC();
  useSubscription(trpc.hub.watch.subscriptionOptions(undefined, { onData: (hub) => onView({ hub, skew: hub.serverNow - Date.now() }) }));
  return null;
}

export function useHub(): HubState {
  return useContext(HubContext);
}

/** The server's clock, refreshed every `intervalMs` while mounted. */
export function useServerNow(intervalMs = 1000): number {
  const { skew } = useHub();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return useMemo(() => now + skew, [now, skew]);
}
