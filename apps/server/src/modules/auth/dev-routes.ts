import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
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

/**
 * Development only (NODE_ENV=development and DEV_LOGIN=1): sign in as a made-up user without
 * Discord, so multi-player flows can be tried in several browser tabs. Ids must start with "dev-".
 */
export function registerDevRoutes(app: FastifyInstance, services: Services): void {
  const { env, users } = services;
  if (env.NODE_ENV !== 'development' || process.env.DEV_LOGIN !== '1') return;

  app.get('/api/dev/login', async (req, reply) => {
    const query = devLoginQuery.safeParse(req.query);
    if (!query.success) return reply.status(400).send({ error: 'bad_request', message: 'Use ?id=dev-alice&name=Alice' });
    const { id, name, returnTo } = query.data;
    const user = users.upsertFromDiscord({ id, username: id, global_name: name, avatar: null });
    return finishWebLogin(reply, services, user.id, returnTo);
  });
}
