import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import type { TRPCError } from '@trpc/server';
import { type CreateFastifyContextOptions, fastifyTRPCPlugin } from '@trpc/server/adapters/fastify';
import { getWSConnectionHandler } from '@trpc/server/adapters/ws';
import Fastify, { type FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { WEB_DIST } from './env';
import { registerDevRoutes } from './modules/auth/dev-routes';
import { registerAuthRoutes } from './modules/auth/routes';
import { registerChesscomRoutes } from './modules/chesscom/routes';
import { registerDailyRoutes } from './modules/daily/routes';
import { registerInteractionRoutes } from './modules/interactions/routes';
import { registerShareRoutes } from './modules/share/routes';
import { registerTelemetryRoutes } from './modules/telemetry/routes';
import { registerUserRoutes } from './modules/users/routes';
import { connectionOf } from './platform/connection';
import { captureError } from './platform/errors';
import {
  clientIp,
  MAX_HTTP_BATCH,
  MAX_SOCKETS_PER_ADDRESS,
  MAX_SUBSCRIPTIONS_PER_SOCKET,
  MAX_WS_PAYLOAD,
  TRPC_BODY_LIMIT,
} from './platform/limits';
import { metrics } from './platform/metrics';
import { securityHeaders, WEB_CSP, WEB_CSP_HEADER } from './platform/security-headers';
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
    // Only the proxies in front of us (the ingress) may say who the client is, as in clientIp.
    trustProxy: (_address: string, hop: number) => hop < services.env.TRUST_PROXY_HOPS,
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
  // Every response gets the baseline headers; every HTML response is the web app (the SPA, /games/:id with its meta tags).
  const baseHeaders = securityHeaders(services.env.PUBLIC_URL);
  app.addHook('onSend', async (_req, reply, payload) => {
    reply.headers(baseHeaders);
    if (String(reply.getHeader('content-type') ?? '').startsWith('text/html')) reply.header(WEB_CSP_HEADER, WEB_CSP);
    return payload;
  });

  await app.register(websocket, { options: { maxPayload: MAX_WS_PAYLOAD } });
  // Before the socket's first message, so the send metrics know every call on it.
  app.websocketServer.on('connection', (socket: WebSocket) => connectionOf(socket));
  // A ceiling per address on open sockets; 1013 is "try again later", so clients back off and retry.
  app.websocketServer.on('connection', (socket: WebSocket, req: IncomingMessage) => {
    const release = services.limits.openSocket(`ip:${clientIp(req, services.env.TRUST_PROXY_HOPS)}`, MAX_SOCKETS_PER_ADDRESS);
    if (release) socket.once('close', release);
    else socket.close(1013, 'Too many connections');
  });
  metrics.watch({
    websockets: () => app.websocketServer.clients.size,
    websocketBufferedMax: () => {
      let max = 0;
      for (const socket of app.websocketServer.clients) max = Math.max(max, socket.bufferedAmount);
      return max;
    },
  });
  const createContext = createContextFactory(services);
  const trpcOptions = {
    router: appRouter,
    createContext,
    // Discord's proxy drops idle sockets; pings keep them open and detect dead ones.
    keepAlive: { enabled: true, pingMs: 25_000, pongWaitMs: 5_000 },
    // HTTP calls and WebSocket messages both end here; the procedure path and call type are the only tags.
    onError({ path, type, error, req }: { path: string | undefined; type: string; error: TRPCError; req: object }) {
      if (error.code === 'INTERNAL_SERVER_ERROR') app.log.error({ path, err: error }, 'tRPC procedure failed');
      captureError(error, { transport: 'raw' in req ? 'http' : 'ws', procedure: path ?? 'unknown', type });
    },
  };
  // Every tRPC HTTP route: room for games.save's PGN, well under Fastify's 1 MiB default.
  app.addHook('onRoute', (route) => {
    if (route.url.startsWith('/api/trpc')) route.bodyLimit = TRPC_BODY_LIMIT;
  });
  await app.register(fastifyTRPCPlugin<AppRouter>, {
    prefix: '/api/trpc',
    // Queries whose input must stay out of addresses (and so out of any access log) come as POST.
    trpcOptions: { ...trpcOptions, maxBatchSize: MAX_HTTP_BATCH, allowMethodOverride: true },
  });
  // The socket route, registered here rather than with `useWSS` so it gets its own batch cap: on a reconnect
  // the client sends all its subscriptions in one batch, which can be more than an HTTP batch holds.
  const onConnection = getWSConnectionHandler<AppRouter>({
    ...trpcOptions,
    wss: app.websocketServer,
    // The adapter's own WebSocket path does the same: the context factory tells sockets apart at runtime.
    createContext: (opts) => createContext(opts as unknown as CreateFastifyContextOptions),
    maxBatchSize: MAX_SUBSCRIPTIONS_PER_SOCKET,
  });
  app.get('/api/trpc', { websocket: true }, (socket, req) => onConnection(socket, req.raw));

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
