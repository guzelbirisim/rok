import type { PublicUser } from '@rok/shared';
import { retryDelayMs } from '@/lib/retry';

export type StartupSession =
  | { status: 'signedIn'; token: string; user: PublicUser }
  /** `rejectedToken`: a stored token the server no longer accepts, to be forgotten. */
  | { status: 'signedOut'; rejectedToken: boolean }
  | { status: 'error'; error: unknown };

export interface StartupDeps {
  isDiscord: boolean;
  signInWithDiscord(): Promise<{ token: string; user: PublicUser }>;
  readStoredToken(): string | null;
  loadUser(token: string): Promise<PublicUser>;
  /** The server said the token is no good (as opposed to the server being unreachable). */
  isRejectedToken(error: unknown): boolean;
}

/**
 * Works out the session at startup: the Discord handshake inside an Activity, otherwise the token
 * this browser kept. Never throws, so the app always leaves its loading screen.
 */
export async function resolveStartupSession(deps: StartupDeps): Promise<StartupSession> {
  try {
    if (deps.isDiscord) {
      const { token, user } = await deps.signInWithDiscord();
      return { status: 'signedIn', token, user };
    }
    const token = deps.readStoredToken();
    if (!token) return { status: 'signedOut', rejectedToken: false };
    try {
      return { status: 'signedIn', token, user: await deps.loadUser(token) };
    } catch (error) {
      if (deps.isRejectedToken(error)) return { status: 'signedOut', rejectedToken: true };
      throw error;
    }
  } catch (error) {
    return { status: 'error', error };
  }
}

export interface StartupRetry {
  /** Rok never answered (offline, the server restarting or being deployed), so trying again can work. */
  isUnreachable(error: unknown): boolean;
  /** False once a newer sign-in (Try again, sign out) took over: this one stops quietly. */
  isCurrent(): boolean;
  sleep(ms: number): Promise<void>;
}

/**
 * resolveStartupSession, tried again by itself while Rok can't be reached. A page opened or reloaded while the
 * server restarts then signs in and picks its game up once the server answers, instead of waiting on Try again.
 * `report` hears every outcome, so the error screen shows in between; the next try waits for it to finish.
 */
export async function signInUntilReachable(
  deps: StartupDeps,
  retry: StartupRetry,
  report: (result: StartupSession) => void | Promise<void>,
): Promise<void> {
  for (let failures = 1; ; failures++) {
    const result = await resolveStartupSession(deps);
    if (!retry.isCurrent()) return;
    await report(result);
    if (result.status !== 'error' || !retry.isUnreachable(result.error)) return;
    await retry.sleep(retryDelayMs(failures));
    if (!retry.isCurrent()) return;
  }
}
