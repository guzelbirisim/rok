import { randomBytes } from 'node:crypto';
import type { LoginHandoff } from '@rok/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Services } from '../../services';
import { clearAuthCookie, readAuthCookie, setAuthCookie } from './cookies';

export const HANDOFF_COOKIE = 'rok_handoff';
const HANDOFF_TTL_MS = 60_000;

interface PendingHandoff {
  userId: string;
  expiresAt: number;
}

/**
 * One-time website sign-in handoffs. After OAuth the server parks the user here under a random id that
 * only the browser which started sign-in holds (HttpOnly cookie); /auth/done redeems it once for a
 * session token. Tokens never travel in URLs, so a link can't sign someone into another account.
 */
export class LoginHandoffs {
  private readonly pending = new Map<string, PendingHandoff>();
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(options: { ttlMs?: number; now?: () => number } = {}) {
    this.ttlMs = options.ttlMs ?? HANDOFF_TTL_MS;
    this.now = options.now ?? Date.now;
  }

  create(userId: string): string {
    this.prune();
    const id = randomBytes(24).toString('base64url');
    this.pending.set(id, { userId, expiresAt: this.now() + this.ttlMs });
    return id;
  }

  /** The user the handoff was made for, or null when it's unknown, expired or already used. */
  redeem(id: string): string | null {
    const handoff = this.pending.get(id);
    this.pending.delete(id);
    return handoff && handoff.expiresAt > this.now() ? handoff.userId : null;
  }

  private prune(): void {
    const now = this.now();
    for (const [id, handoff] of this.pending) if (handoff.expiresAt <= now) this.pending.delete(id);
  }
}

/** Ends a website sign-in: parks the user for this browser and sends it to the web app's landing page. */
export function finishWebLogin(
  reply: FastifyReply,
  { env, handoffs }: Pick<Services, 'env' | 'handoffs'>,
  userId: string,
  returnTo: string,
) {
  setAuthCookie(reply, HANDOFF_COOKIE, handoffs.create(userId), HANDOFF_TTL_MS / 1000, env.PUBLIC_URL.startsWith('https:'));
  const done = new URL('/auth/done', env.PUBLIC_URL);
  done.hash = new URLSearchParams({ returnTo }).toString();
  return reply.redirect(done.toString());
}

/** POST /api/auth/handoff: trades this browser's handoff cookie for a session token, once. */
export function registerHandoffRoute(app: FastifyInstance, { env, handoffs, users, tokens }: Services): void {
  app.post('/api/auth/handoff', async (req, reply) => {
    const secure = env.PUBLIC_URL.startsWith('https:');
    const id = readAuthCookie(req, HANDOFF_COOKIE, secure);
    clearAuthCookie(reply, HANDOFF_COOKIE, secure);
    reply.header('Cache-Control', 'no-store');
    const userId = id ? handoffs.redeem(id) : null;
    const user = userId ? users.get(userId) : null;
    if (!user) return reply.status(401).send({ error: 'handoff_expired', message: 'Sign-in expired, please try again' });
    const body: LoginHandoff = { token: await tokens.sign(user.id) };
    return body;
  });
}
