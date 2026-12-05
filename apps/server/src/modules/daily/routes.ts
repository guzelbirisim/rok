import { DEFAULT_LOCALE, matchLocale } from '@rok/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Services } from '../../services';

const params = z.object({ number: z.coerce.number().int().min(1).max(100_000) });
const query = z.object({ g: z.string().min(1).max(32), sig: z.string().min(1).max(64), lang: z.string().max(16).optional() });

/** The channel recap image. Its URL is signed by daily.recapUrl, since an <img> can't send the session token. */
export function registerDailyRoutes(app: FastifyInstance, { daily }: Services): void {
  app.get('/api/daily/:number/recap.png', async (req, reply) => {
    const p = params.safeParse(req.params);
    const q = query.safeParse(req.query);
    const png =
      p.success && q.success
        ? await daily.recapImage(p.data.number, q.data.g, q.data.sig, matchLocale(q.data.lang) ?? DEFAULT_LOCALE)
        : null;
    if (!png) return reply.status(404).send({ error: 'not_found', message: 'No such recap' });
    // Results change while people play, so only a short private cache.
    return reply.header('Cache-Control', 'private, max-age=60').type('image/png').send(png);
  });
}
