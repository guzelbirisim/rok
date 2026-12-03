import type { SessionView } from '@chessdc/shared';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useCallback, useRef, useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { nextClockOffset } from './clockMath';
import { isOlderView } from './viewOrder';

export interface SessionFeed {
  view: SessionView | null;
  /** Device time the current view arrived. */
  receivedAt: number;
  /** See nextClockOffset: device-to-server skew plus the fastest delivery seen. */
  offset: number;
  error: string | null;
  /** The server says this session doesn't exist (never did, or it was discarded). */
  notFound: boolean;
  /** Adopt a view that came back from a command, ahead of the subscription. */
  accept: (view: SessionView) => void;
}

/** Follows one session: full views from `sessions.watch`, the newest projection (seq) wins. */
export function useSessionFeed(id: string): SessionFeed {
  const trpc = useTRPC();
  const offset = useRef<number | null>(null);
  const [state, setState] = useState<{ view: SessionView | null; receivedAt: number }>({ view: null, receivedAt: 0 });

  const accept = useCallback((view: SessionView) => {
    const receivedAt = Date.now();
    offset.current = nextClockOffset(offset.current, receivedAt, view.serverNow);
    setState((s) => (s.view?.id === view.id && isOlderView(view, s.view) ? s : { view, receivedAt }));
  }, []);

  const sub = useSubscription(trpc.sessions.watch.subscriptionOptions({ id }, { onData: accept }));
  const view = state.view?.id === id ? state.view : null;
  return {
    view,
    receivedAt: state.receivedAt,
    offset: offset.current ?? 0,
    error: sub.error?.message ?? null,
    notFound: sub.error?.data?.code === 'NOT_FOUND',
    accept,
  };
}
