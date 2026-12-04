import { z } from 'zod';

export interface PublicUser {
  id: string;
  name: string;
  avatarUrl: string;
}

export interface ActivityAuthResult {
  /** Discord access token for `discordSdk.commands.authenticate`. */
  accessToken: string;
  /** Rok session token for HTTP (Bearer) and WebSocket (connectionParams.token). */
  token: string;
  user: PublicUser;
  /** Where to open after sign-in: set when the player launched Rok with a Play now! button in a Discord message. */
  launchPath?: string;
}

/** Response of POST /api/auth/handoff: the website session token, given once to the browser that signed in. */
export const loginHandoffSchema = z.object({ token: z.string().min(1) });
export type LoginHandoff = z.infer<typeof loginHandoffSchema>;
