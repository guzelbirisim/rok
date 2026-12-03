import { useRouter } from '@tanstack/react-router';
import { TRPCClientError } from '@trpc/client';
import { useCallback } from 'react';
import { trpcClient } from '@/lib/trpc';
import { type JumpOrigin, jumpStillWanted } from './jump';

/** Whether the server knows this session. Only NOT_FOUND counts as "no"; other failures throw. */
export async function sessionExists(id: string): Promise<boolean> {
  try {
    await trpcClient.sessions.get.query({ id });
    return true;
  } catch (err) {
    if (err instanceof TRPCClientError && err.data?.code === 'NOT_FOUND') return false;
    throw err;
  }
}

// The one owner of navigation into sessions: every open bumps `intent`, so a slower automatic jump
// started earlier gives way; concurrent automatic jumps to the same session share one check.
let intent = 0;
const inFlight = new Map<string, Promise<boolean>>();

const sessionPath = (id: string) => `/s/${id}`;

/** Opens a session the user asked for (accepted a challenge, sat at a table). Overrides pending automatic jumps. */
export function useOpenSession(): (id: string) => void {
  const router = useRouter();
  return useCallback(
    (id: string) => {
      intent++;
      if (router.state.location.pathname !== sessionPath(id)) void router.navigate({ to: '/s/$id', params: { id } });
    },
    [router],
  );
}

/**
 * Navigation nobody clicked (a game started, a rematch, the next tournament pairing): checks the
 * session exists, coalesces repeats, and gives way if the user moved on or opened something else
 * while it checked. Resolves true when it navigated.
 */
export function useAutoOpenSession(): (id: string) => Promise<boolean> {
  const router = useRouter();
  return useCallback(
    (id: string) => {
      if (router.state.location.pathname === sessionPath(id)) return Promise.resolve(false);
      const pending = inFlight.get(id);
      if (pending) return pending;
      const start: JumpOrigin = { href: router.state.location.href, intent };
      const jump = (async () => {
        try {
          if (!(await sessionExists(id))) return false;
        } catch (err) {
          console.warn(`Not opening session ${id}: couldn't check it`, err);
          return false;
        }
        if (!jumpStillWanted(start, { href: router.state.location.href, intent })) return false;
        intent++;
        await router.navigate({ to: '/s/$id', params: { id } });
        return true;
      })().finally(() => inFlight.delete(id));
      inFlight.set(id, jump);
      return jump;
    },
    [router],
  );
}
