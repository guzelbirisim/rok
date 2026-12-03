import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Services } from '../../services';

const params = z.object({ id: z.string().min(1).max(64) });
const FETCH_TIMEOUT_MS = 8_000;

/** Same-origin proxy for Discord avatars: Discord's Activity CSP blocks images from other hosts. */
export function registerUserRoutes(app: FastifyInstance, { users }: Services): void {
  app.get('/api/users/:id/avatar', async (req, reply) => {
    const parsed = params.safeParse(req.params);
    const source = parsed.success ? users.avatarSource(parsed.data.id) : null;
    const url = source ? URL.parse(source) : null;
    if (url?.protocol !== 'https:' || url.hostname !== 'cdn.discordapp.com') {
      return reply.status(404).send({ error: 'not_found', message: 'No avatar' });
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).catch(() => null);
    const type = res?.headers.get('content-type') ?? '';
    if (!res?.ok || !res.body || !type.startsWith('image/')) return reply.status(404).send({ error: 'not_found', message: 'No avatar' });
    // The path carries the avatar version (?v=), so each URL always shows the same picture.
    return reply
      .type(type)
      .header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
      .send(Readable.fromWeb(res.body as NodeReadableStream<Uint8Array>));
  });
}
