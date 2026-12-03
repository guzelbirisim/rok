import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { chesscomUsernameSchema } from '@chessdc/shared';
import { TRPCError } from '@trpc/server';
import { getHTTPStatusCodeFromError } from '@trpc/server/http';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Services } from '../../services';

const avatarParams = z.object({ username: chesscomUsernameSchema });

/** Same-origin proxy for chess.com avatars: Discord's CSP blocks images from other hosts. */
export function registerChesscomRoutes(app: FastifyInstance, { chesscom }: Services): void {
  app.get('/api/chesscom/players/:username/avatar', async (req, reply) => {
    const params = avatarParams.safeParse(req.params);
    if (!params.success) return reply.status(400).send({ error: 'bad_username', message: 'Not a valid chess.com username' });
    let image: Response | null;
    try {
      image = await chesscom.avatar(params.data.username);
    } catch (err) {
      if (!(err instanceof TRPCError)) throw err;
      return reply.status(getHTTPStatusCodeFromError(err)).send({ error: err.code, message: err.message });
    }
    if (!image?.body) return reply.status(404).send({ error: 'not_found', message: 'No avatar' });
    return reply
      .type(image.headers.get('content-type')!)
      .header('Cache-Control', 'public, max-age=86400')
      .send(Readable.fromWeb(image.body as NodeReadableStream<Uint8Array>));
  });
}
