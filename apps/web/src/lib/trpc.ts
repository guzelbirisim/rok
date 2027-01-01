import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { AppRouter } from '@rok/server/router';
import { MutationCache, QueryClient } from '@tanstack/react-query';
import { createTRPCClient, createWSClient, httpBatchLink, retryLink, splitLink, TRPCClientError, wsLink } from '@trpc/client';
import { createTRPCContext, createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { useSyncExternalStore } from 'react';
import { showDrainBannerAgain } from '@/stores/serverStatus';
import { activeLocale } from './i18n/current';
import { createBackoff } from './retry';
import { isUnreachable, transportRetry } from './transport';

/** Rok session token used for every request; owned by the session store. */
let authToken: string | null = null;

const wsUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/trpc`;

export type SocketEvent = { state: 'open' } | { state: 'close'; code?: number };
const socketListeners = new Set<(event: SocketEvent) => void>();

/** Open and close events of the realtime socket (telemetry). Returns the unsubscribe. */
export function onSocketEvent(listener: (event: SocketEvent) => void): () => void {
  socketListeners.add(listener);
  return () => socketListeners.delete(listener);
}

/**
 * Waits between socket attempts. tRPC's own backoff grows to 30 s and can't be cut short, so a game could sit behind
 * "Reconnecting…" for half a minute after the server is back; this one caps at 5 s and "Try now" ends it.
 */
const socketBackoff = createBackoff();
/** When the socket last became ready. One that served for a while starts afresh; one closed right away keeps backing off. */
let readyAt: number | null = null;
const STABLE_MS = 2_000;

// Lazy: the socket opens with the first subscription and closes when none are left.
const wsClient = createWSClient({
  // Read before every attempt, so the wait between attempts happens here.
  url: async () => {
    if (readyAt !== null && Date.now() - readyAt > STABLE_MS) socketBackoff.reset();
    readyAt = null;
    await socketBackoff.wait();
    return wsUrl;
  },
  retryDelayMs: () => 0,
  // Server text (errors, cards) follows the page language; a socket keeps the language it opened with.
  connectionParams: () => ({ locale: activeLocale(), ...(authToken ? { token: authToken } : {}) }),
  lazy: { enabled: true, closeMs: 5_000 },
  onOpen: () => {
    for (const listener of socketListeners) listener({ state: 'open' });
  },
  onClose: (cause) => {
    for (const listener of socketListeners) listener({ state: 'close', code: cause?.code });
  },
});

wsClient.connectionState.subscribe({
  next: (state) => {
    if (state.state === 'pending') readyAt = Date.now();
  },
});

const httpOptions = {
  url: '/api/trpc',
  // The server refuses bigger batches (MAX_HTTP_BATCH).
  maxItems: 10,
  headers: () => ({ 'Accept-Language': activeLocale(), ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) }),
};

export const trpcClient = createTRPCClient<AppRouter>({
  links: [
    splitLink({
      condition: (op) => op.type === 'subscription',
      true: [retryLink(transportRetry), wsLink({ client: wsClient })],
      false: splitLink({
        // Friends' ids go in the body: a query's input is part of its address, which web servers write down.
        condition: (op) => op.path === 'friends.board',
        true: httpBatchLink({ ...httpOptions, methodOverride: 'POST' }),
        false: httpBatchLink(httpOptions),
      }),
    }),
  ],
});

/**
 * Switches the identity used for requests. The socket's connection params are sent once per connection, so the
 * socket is closed and the next subscription reconnects as the new user. Await it before anything subscribes as
 * that user: closing waits for a socket that's still opening, and a subscription started meanwhile would ride the
 * socket being closed (on a slow Discord DM launch: "Active connection is not open").
 */
export async function setAuthToken(token: string | null): Promise<void> {
  if (token === authToken) return;
  authToken = token;
  if (!wsClient.connection) return;
  // A socket waiting between attempts would hold the close up until its wait ends.
  socketBackoff.now();
  await wsClient.close();
  // Closed on purpose, not failed: the new user's socket opens at once.
  socketBackoff.reset();
  readyAt = null;
}

export const queryClient = new QueryClient({
  // Every screen toasts the server's own words when a new game can't start before an update; the banner comes back too.
  mutationCache: new MutationCache({
    onError: (error) => {
      if (isDrainRefusal(error)) showDrainBannerAgain();
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Auth and validation errors won't fix themselves; only retry network hiccups.
      retry: (failures, error) =>
        failures < 2 && !(error instanceof TRPCClientError && error.data?.httpStatus && error.data.httpStatus < 500),
    },
  },
});

/** React hooks: `const trpc = useTRPC(); useQuery(trpc.auth.me.queryOptions())`. */
export const { TRPCProvider, useTRPC, useTRPCClient } = createTRPCContext<AppRouter>();

/** Same options proxy for code outside components (route loaders). */
export const trpc = createTRPCOptionsProxy<AppRouter>({ client: trpcClient, queryClient });

export type ConnectionState = 'idle' | 'connecting' | 'online' | 'reconnecting';

function readConnectionState(): ConnectionState {
  const state = wsClient.connectionState.get();
  if (state.state === 'pending') return 'online';
  if (state.state === 'connecting') return state.error ? 'reconnecting' : 'connecting';
  return 'idle';
}

function subscribeConnectionState(onChange: () => void): () => void {
  const sub = wsClient.connectionState.subscribe({ next: onChange });
  return () => sub.unsubscribe();
}

/** Live state of the realtime socket ('idle' while no subscription needs it). */
export function useConnectionState(): ConnectionState {
  return useSyncExternalStore(subscribeConnectionState, readConnectionState);
}

/**
 * "Try now" while reconnecting: the next socket attempt starts at once instead of after its wait, and data that
 * failed to load while Rok was away loads again. Live views come back by themselves once the socket is up.
 */
export function reconnectNow(): void {
  socketBackoff.now();
  void queryClient.refetchQueries({ type: 'active', predicate: (query) => query.state.status === 'error' });
}

/** Rok turned down a new game (table, challenge, tournament start) because an update is about to happen. */
export function isDrainRefusal(error: unknown): boolean {
  return error instanceof TRPCClientError && error.data?.code === 'SERVICE_UNAVAILABLE';
}

/**
 * User-readable message for any error thrown by a tRPC call. A call that never got Rok's answer carries only the
 * browser's technical text, so players get a plain line instead.
 */
export function errorMessage(error: unknown): string {
  if (isUnreachable(error)) return i18n._(msg`Can't reach Rok right now. Check your connection and try again.`);
  if (error instanceof Error) return error.message;
  return i18n._(msg`Something went wrong`);
}
