import type { PublicUser } from '@rok/shared';
import { TRPCClientError } from '@trpc/client';
import { create } from 'zustand';
import { isDiscord, signInWithDiscordActivity } from '@/lib/discord';
import { localStore } from '@/lib/storage';
import { isUnreachable } from '@/lib/transport';
import { queryClient, setAuthToken, trpcClient } from '@/lib/trpc';
import { signInUntilReachable } from './startupSession';

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn' | 'error';

interface SessionStore {
  status: SessionStatus;
  user: PublicUser | null;
  token: string | null;
  /** Why signing in failed, null when it didn't. Kept as the error and put into words (`errorMessage`) while rendering, in the player's language. */
  error: unknown;
  /** Website: redirect to Discord sign-in, coming back to `returnTo` (default: the current page). */
  signIn(returnTo?: string): void;
  /** Website: forget the session on this device. */
  signOut(): void;
  /**
   * Website OAuth landing: redeems the one-time handoff the server left for this browser.
   * Resolves false when there was none (expired, or sign-in started elsewhere).
   */
  completeWebSignIn(): Promise<boolean>;
  /** Run the startup sign-in again after an error. */
  retry(): void;
}

const TOKEN_KEY = 'chessdc.token';

// Bumped by every action that replaces the session, so a slower earlier attempt can't overwrite it.
let epoch = 0;
let started = false;

function isRejectedToken(error: unknown): boolean {
  return error instanceof TRPCClientError && error.data?.code === 'UNAUTHORIZED';
}

async function loadUser(token: string): Promise<PublicUser> {
  await setAuthToken(token);
  return trpcClient.auth.me.query();
}

/** POST /api/auth/handoff (a plain route: the handoff cookie only reaches /api/auth). */
async function redeemHandoff(): Promise<string | null> {
  try {
    const res = await fetch('/api/auth/handoff', { method: 'POST', credentials: 'same-origin' });
    if (!res.ok) return null;
    // The shared schemas (and zod) load only on this landing page, keeping them out of the entry chunk.
    const { loginHandoffSchema } = await import('@rok/shared');
    const body = loginHandoffSchema.safeParse(await res.json());
    return body.success ? body.data.token : null;
  } catch {
    return null;
  }
}

export const useSession = create<SessionStore>()((set) => {
  /**
   * Published only once the socket switched to the new identity (`setAuthToken`): the screens that open now subscribe
   * as this user, and none rides the old socket while it closes. A newer sign-in or sign-out meanwhile wins.
   */
  async function signedIn(token: string, user: PublicUser, attempt: number): Promise<void> {
    await setAuthToken(token);
    if (attempt !== epoch) return;
    set({ status: 'signedIn', token, user, error: null });
    // Launch timing for telemetry: the first sign-in of this page load.
    if (!performance.getEntriesByName('rok:auth').length) performance.mark('rok:auth');
  }

  async function signedOut(): Promise<void> {
    localStore.remove(TOKEN_KEY);
    await setAuthToken(null);
    queryClient.clear();
    set({ status: 'signedOut', token: null, user: null, error: null });
  }

  async function bootstrap(): Promise<void> {
    const attempt = ++epoch;
    set({ status: 'loading', error: null });
    await signInUntilReachable(
      {
        isDiscord,
        signInWithDiscord: signInWithDiscordActivity,
        readStoredToken: () => localStore.get(TOKEN_KEY),
        loadUser,
        isRejectedToken,
      },
      {
        isUnreachable,
        isCurrent: () => attempt === epoch,
        sleep: (ms) => {
          const { promise, resolve } = Promise.withResolvers<void>();
          setTimeout(resolve, ms);
          return promise;
        },
      },
      async (result) => {
        if (result.status === 'signedIn') await signedIn(result.token, result.user, attempt);
        else if (result.status === 'signedOut') await signedOut();
        else set({ status: 'error', error: result.error });
      },
    );
  }

  return {
    status: 'loading',
    user: null,
    token: null,
    error: null,
    signIn(returnTo = location.pathname + location.search) {
      location.href = `/api/auth/discord/login?returnTo=${encodeURIComponent(returnTo)}`;
    },
    signOut() {
      epoch++;
      void signedOut();
    },
    async completeWebSignIn() {
      const attempt = ++epoch;
      set({ status: 'loading', error: null });
      const token = await redeemHandoff();
      if (attempt !== epoch) return token !== null;
      if (!token) {
        // Nothing to adopt: keep whatever session this browser already had.
        await bootstrap();
        return false;
      }
      try {
        const user = await loadUser(token);
        if (attempt !== epoch) return true;
        // Blocked storage only means the sign-in lasts until the tab closes.
        localStore.set(TOKEN_KEY, token);
        await signedIn(token, user, attempt);
        return true;
      } catch (error) {
        if (attempt === epoch) set({ status: 'error', error });
        return false;
      }
    },
    retry() {
      void bootstrap();
    },
  };
});

/** Starts the session once per page load (Discord handshake, or website token check). */
export function startSession(): void {
  if (started) return;
  started = true;
  useSession.getState().retry();
}

/** The signed-in user. Only call it where the shell guarantees a session (non-public routes). */
export function useUser(): PublicUser {
  const user = useSession((s) => s.user);
  if (!user) throw new Error('useUser needs a signed-in session');
  return user;
}
