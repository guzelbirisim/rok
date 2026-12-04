import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { WEB_DIST } from '../../env';
import type { Services } from '../../services';
import { gameOgMeta, injectOgMeta } from './og';

const idParams = z.object({ id: z.string().min(1).max(32) });
const imageQuery = z.object({ flip: z.literal('1').optional() });

/** Binary board images and, in production, replay pages with link-preview tags. */
export function registerShareRoutes(app: FastifyInstance, { share, games }: Services): void {
  app.get('/api/games/:id/image.png', async (req, reply) => {
    const params = idParams.safeParse(req.params);
    const query = imageQuery.safeParse(req.query);
    const png = params.success ? await share.gameImage(params.data.id, query.success && query.data.flip === '1') : null;
    if (!png) return reply.status(404).send({ error: 'not_found', message: 'No board picture for this game' });
    return reply.header('Cache-Control', 'public, max-age=31536000, immutable').type('image/png').send(png);
  });

  // Crawlers don't run JS, so the replay page gets its meta tags server-side. In dev Vite serves the SPA.
  const indexPath = path.join(WEB_DIST, 'index.html');
  if (!fs.existsSync(indexPath)) return;
  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  app.get('/games/:id', async (req, reply) => {
    const params = idParams.safeParse(req.params);
    const game = params.success ? games.get(params.data.id) : null;
    return reply
      .type('text/html')
      .header('Cache-Control', 'no-cache')
      .send(game ? injectOgMeta(indexHtml, gameOgMeta(game, share.origin)) : indexHtml);
  });
}
