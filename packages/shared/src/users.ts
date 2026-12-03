import { z } from 'zod';

export interface PublicUser {
  id: string;
  name: string;
  avatarUrl: string;
}

export interface ActivityAuthResult {
  /** Discord access token for `discordSdk.commands.authenticate`. */
  accessToken: string;
  /** chessdc session token for HTTP (Bearer) and WebSocket (connectionParams.token). */
  token: string;
  user: PublicUser;
}

/** Response of POST /api/auth/handoff: the website session token, given once to the browser that signed in. */
export const loginHandoffSchema = z.object({ token: z.string().min(1) });
export type LoginHandoff = z.infer<typeof loginHandoffSchema>;
