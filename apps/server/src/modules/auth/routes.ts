import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Services } from '../../services';
import { readCookie, setAuthCookie } from './cookies';
import { finishWebLogin, registerHandoffRoute } from './handoff';

const NONCE_COOKIE = 'chessdc_oauth';

/** In-app paths only: "/x", never "//host" or "/\host" (browsers treat both as other origins). */
const localPath = z
  .string()
  .max(500)
  .regex(/^\/(?![/\\])/);
const loginQuery = z.object({ returnTo: localPath.default('/') });
const callbackQuery = z.object({ code: z.string().min(1), state: z.string().min(1) });

function sameNonce(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Website sign-in: a classic OAuth2 redirect flow, which needs plain HTTP redirects rather than tRPC. */
export function registerAuthRoutes(app: FastifyInstance, services: Services): void {
  const { env, discord, tokens, users } = services;
  const redirectUri = new URL('/api/auth/discord/callback', env.PUBLIC_URL).toString();
  const secure = env.PUBLIC_URL.startsWith('https:');

  app.get('/api/auth/discord/login', async (req, reply) => {
    const query = loginQuery.safeParse(req.query);
    const returnTo = query.success ? query.data.returnTo : '/';
    const nonce = randomBytes(16).toString('base64url');
    setAuthCookie(reply, NONCE_COOKIE, nonce, 600, secure);
    const url = new URL('https://discord.com/oauth2/authorize');
    url.search = new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: 'identify',
      state: await tokens.signState(returnTo, nonce),
      prompt: 'none',
    }).toString();
    return reply.redirect(url.toString());
  });

  app.get('/api/auth/discord/callback', async (req, reply) => {
    const query = callbackQuery.safeParse(req.query);
    const state = query.success ? await tokens.verifyState(query.data.state) : null;
    const cookie = readCookie(req, NONCE_COOKIE);
    setAuthCookie(reply, NONCE_COOKIE, '', 0, secure);
    if (!query.success || !state || !cookie || !sameNonce(cookie, state.nonce) || !localPath.safeParse(state.returnTo).success) {
      return reply.redirect(new URL('/?signin=expired', env.PUBLIC_URL).toString());
    }
    const { access_token } = await discord.exchangeCode(query.data.code, redirectUri);
    const user = users.upsertFromDiscord(await discord.getCurrentUser(access_token));
    return finishWebLogin(reply, services, user.id, state.returnTo);
  });

  registerHandoffRoute(app, services);
}
