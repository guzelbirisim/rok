import type { IncomingMessage } from 'node:http';
import { matchLocale, negotiateLocale } from '@rok/shared';
import type { CreateFastifyContextOptions } from '@trpc/server/adapters/fastify';
import type { WebSocket } from 'ws';
import { UserError } from '../i18n';
import { connectionOf } from '../platform/connection';
import { clientIp, MAX_SOCKETS_PER_USER } from '../platform/limits';
import type { Services } from '../services';
import type { Context } from './init';

/**
 * Resolves the caller. HTTP requests authenticate only with `Authorization: Bearer` (tRPC would
 * also read connectionParams from the URL there, which ends up in logs). WebSocket connections
 * send the token in their first message (wsLink `connectionParams`), since browsers can't set
 * headers on WebSockets. The adapter gives WebSockets the raw IncomingMessage (no `.raw`). The language
 * comes the same way: `Accept-Language` over HTTP, connectionParams `locale` on a socket. A socket's context is
 * made once, so that's where a user's sockets are counted.
 */
export function createContextFactory(services: Services) {
  return async ({ req, res, info }: CreateFastifyContextOptions): Promise<Context> => {
    const isWebSocket = !('raw' in req);
    const header = req.headers.authorization;
    const token = isWebSocket ? (info.connectionParams?.token ?? null) : header?.startsWith('Bearer ') ? header.slice(7) : null;
    const userId = token ? await services.tokens.verify(token) : null;
    const languages = req.headers['accept-language'];
    const locale = (isWebSocket ? matchLocale(info.connectionParams?.locale) : null) ?? negotiateLocale(languages);
    // On a socket the adapter passes the WebSocket itself as `res`.
    const socket = isWebSocket ? (res as unknown as WebSocket) : null;
    const raw = isWebSocket ? (req as unknown as IncomingMessage) : req.raw;
    const ip = clientIp(raw, services.env.TRUST_PROXY_HOPS);
    const user = userId ? services.users.get(userId) : null;
    if (!socket) return { user, services, locale, ip };
    if (user) {
      const release = services.limits.openSocket(`user:${user.id}`, MAX_SOCKETS_PER_USER);
      if (!release) throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'Rok is open in too many places. Close a tab and try again.');
      // It may have closed while the token was checked; then its close event has passed already.
      if (socket.readyState === socket.OPEN) socket.once('close', release);
      else release();
    }
    return { user, services, locale, ip, connection: connectionOf(socket) };
  };
}
