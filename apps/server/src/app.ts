import fs from 'node:fs';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import { fastifyTRPCPlugin } from '@trpc/server/adapters/fastify';
import Fastify, { type FastifyInstance } from 'fastify';
import { WEB_DIST } from './env';
import { registerDevRoutes } from './modules/auth/dev-routes';
import { registerAuthRoutes } from './modules/auth/routes';
import { registerChesscomRoutes } from './modules/chesscom/routes';
import { registerDailyRoutes } from './modules/daily/routes';
import { registerInteractionRoutes } from './modules/interactions/routes';
import { registerShareRoutes } from './modules/share/routes';
import { registerTelemetryRoutes } from './modules/telemetry/routes';
import { registerUserRoutes } from './modules/users/routes';
import { captureError } from './platform/errors';
import { metrics } from './platform/metrics';
import type { Services } from './services';
import { createContextFactory } from './trpc/context';
import { type AppRouter, appRouter } from './trpc/router';

export async function buildApp(services: Services): Promise<FastifyInstance> {
  const app = Fastify({
    // Request logs keep only the method and path: no IP addresses or ports (the privacy policy promises
    // it) and no query strings, which can carry one-time OAuth codes and tRPC inputs.
    logger:
      services.env.NODE_ENV === 'test'
        ? false
        : {
            level: 'info',
            serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split('?')[0] }) },
          },
    trustProxy: true,
    // tRPC batches several calls into one GET URL.
    routerOptions: { maxParamLength: 5000 },
  });
  metrics.instrumentHttp(app);
  // Raw routes; 4xx (validation, Fastify's own) are skipped by captureError.
  app.addHook('onError', async (req, _reply, error) => {
    captureError(error, { transport: 'http', route: req.routeOptions.url ?? 'unmatched' });
  });
  // Session and tournament timers checkpoint and stop, then the engine threads, with the app.
  app.addHook('onClose', () => services.close());

  await app.register(websocket);
  metrics.watch({ websockets: () => app.websocketServer.clients.size });
  await app.register(fastifyTRPCPlugin<AppRouter>, {
    prefix: '/api/trpc',
    useWSS: true,
    trpcOptions: {
      router: appRouter,
      createContext: createContextFactory(services),
      // Discord's proxy drops idle sockets; pings keep them open and detect dead ones.
      keepAlive: { enabled: true, pingMs: 25_000, pongWaitMs: 5_000 },
      // HTTP calls and WebSocket messages both end here; the procedure path and call type are the only tags.
      onError({ path, type, error, req }) {
        if (error.code === 'INTERNAL_SERVER_ERROR') app.log.error({ path, err: error }, 'tRPC procedure failed');
        captureError(error, { transport: 'raw' in req ? 'http' : 'ws', procedure: path ?? 'unknown', type });
      },
    },
  });

  registerAuthRoutes(app, services);
  registerDevRoutes(app, services);
  registerChesscomRoutes(app, services);
  registerDailyRoutes(app, services);
  registerInteractionRoutes(app, services);
  registerShareRoutes(app, services);
  registerTelemetryRoutes(app, services);
  registerUserRoutes(app, services);
  // Kubelet probes hit this every few seconds: keep them out of the request log.
  app.get('/api/health', { logLevel: 'silent' }, async () => ({ ok: true }));

  // Production: serve the built web app; unknown non-API GETs fall back to the SPA.
  if (fs.existsSync(WEB_DIST)) {
    await app.register(fastifyStatic, { root: WEB_DIST, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.type('text/html').sendFile('index.html');
      return reply.status(404).send({ error: 'not_found' });
    });
  }

  return app;
}
