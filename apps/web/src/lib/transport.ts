import { TRPCClientError } from '@trpc/client';
import { retryDelayMs } from './retry';

/** True when Rok never answered (offline, the server down or restarting, a broken reply), as opposed to Rok saying no. */
export function isUnreachable(error: unknown): boolean {
  return error instanceof TRPCClientError && !error.shape;
}

/**
 * `retryLink` options for subscriptions: subscribe again when one failed in transport rather than on the server, as
 * when a sign-in swaps the socket while it's still opening (a slow Discord DM launch) or Rok didn't answer. The screen
 * keeps its connecting state meanwhile. Errors the server sent (not in this room, not found) still reach it.
 */
export const transportRetry = {
  retry: ({ error }: { error: unknown }) => isUnreachable(error),
  retryDelayMs,
};
