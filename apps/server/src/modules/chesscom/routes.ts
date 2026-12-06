import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { chesscomUsernameSchema, negotiateLocale } from '@rok/shared';
import { TRPCError } from '@trpc/server';
import { getHTTPStatusCodeFromError } from '@trpc/server/http';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { callerKey, clientIp, tooManyRequests } from '../../platform/limits';
import { PROXIED_IMAGE_HEADERS, proxiedImageType } from '../../platform/security-headers';
import type { Services } from '../../services';

const avatarParams = z.object({ username: chesscomUsernameSchema });

/** Same-origin proxy for chess.com avatars: Discord's CSP blocks images from other hosts. */
export function registerChesscomRoutes(app: FastifyInstance, { chesscom, limits, env }: Services): void {
  app.get('/api/chesscom/players/:username/avatar', async (req, reply) => {
    const params = avatarParams.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'bad_username', message: 'Not a valid chess.com username' });
    // By address: an <img> sends no token.
    if (!limits.take('chesscomAvatar', callerKey(null, clientIp(req.raw, env.TRUST_PROXY_HOPS)))) {
      const message = tooManyRequests().localized(negotiateLocale(req.headers['accept-language']));
      return reply.status(429).send({ error: 'TOO_MANY_REQUESTS', message });
    }
    let image: Response | null;
    try {
      image = await chesscom.avatar(params.data.username);
    } catch (err) {
      if (!(err instanceof TRPCError)) throw err;
      return reply.status(getHTTPStatusCodeFromError(err)).send({ error: err.code, message: err.message });
    }
    if (!image?.body) return reply.status(404).send({ error: 'not_found', message: 'No avatar' });
    return reply
      .type(proxiedImageType(image.headers.get('content-type'))!)
      .headers(PROXIED_IMAGE_HEADERS)
      .header('Cache-Control', 'public, max-age=86400')
      .send(Readable.fromWeb(image.body as NodeReadableStream<Uint8Array>));
  });
}
