import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Env } from '../../env';
import type { Services } from '../../services';
import { finishWebLogin } from './handoff';

const devLoginQuery = z.object({
  id: z.string().regex(/^dev-[a-z0-9-]{1,30}$/),
  name: z.string().min(1).max(40),
  returnTo: z
    .string()
    .regex(/^\/(?![/\\])/)
    .default('/'),
});

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Dev login fails closed: it needs NODE_ENV=development, DEV_LOGIN=1 and a localhost PUBLIC_URL, so a
 * copied development `.env` on a public machine (or a missing NODE_ENV) can't open it.
 */
export function devLoginAllowed(env: Pick<Env, 'NODE_ENV' | 'PUBLIC_URL' | 'DEV_LOGIN'>): boolean {
  return env.NODE_ENV === 'development' && env.DEV_LOGIN === '1' && LOCAL_HOSTS.includes(new URL(env.PUBLIC_URL).hostname);
}

/**
 * Development only (see `devLoginAllowed`): sign in as a made-up user without Discord, so
 * multi-player flows can be tried in several browser tabs. Ids must start with "dev-".
 */
export function registerDevRoutes(app: FastifyInstance, services: Services): void {
  const { env, users } = services;
  if (!devLoginAllowed(env)) {
    if (env.DEV_LOGIN === '1') app.log.warn('DEV_LOGIN=1 ignored: dev login needs NODE_ENV=development and a localhost PUBLIC_URL');
    return;
  }
  app.log.warn('DEV LOGIN IS ON: anyone who can reach this server can sign in as a dev-* user at /api/dev/login. Never expose it.');

  app.get('/api/dev/login', async (req, reply) => {
    const query = devLoginQuery.safeParse(req.query);
    if (!query.success) return reply.status(400).send({ error: 'bad_request', message: 'Use ?id=dev-alice&name=Alice' });
    const { id, name, returnTo } = query.data;
    const user = users.upsertFromDiscord({ id, username: id, global_name: name, avatar: null });
    return finishWebLogin(reply, services, user.id, returnTo);
  });
}
