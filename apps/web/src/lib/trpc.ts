import type { AppRouter } from '@rok/server/router';
import { QueryClient } from '@tanstack/react-query';
import { createTRPCClient, createWSClient, httpBatchLink, splitLink, TRPCClientError, wsLink } from '@trpc/client';
import { createTRPCContext, createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { useSyncExternalStore } from 'react';
import { activeLocale } from './i18n/current';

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

// Lazy: the socket opens with the first subscription and closes when none are left.
const wsClient = createWSClient({
  url: wsUrl,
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

export const trpcClient = createTRPCClient<AppRouter>({
  links: [
    splitLink({
      condition: (op) => op.type === 'subscription',
      true: wsLink({ client: wsClient }),
      false: httpBatchLink({
        url: '/api/trpc',
        headers: () => ({ 'Accept-Language': activeLocale(), ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) }),
      }),
    }),
  ],
});

/**
 * Switches the identity used for requests. The socket's connection params are sent once
 * per connection, so an open socket is closed and the next subscription reconnects as the new user.
 */
export function setAuthToken(token: string | null): void {
  if (token === authToken) return;
  authToken = token;
  if (wsClient.connection) void wsClient.close();
}

export const queryClient = new QueryClient({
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

/** User-readable message for any error thrown by a tRPC call. */
export function errorMessage(error: unknown): string {
  if (error instanceof TRPCClientError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong';
}
