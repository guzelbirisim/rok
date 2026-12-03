import type { PublicUser } from '@chessdc/shared';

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
