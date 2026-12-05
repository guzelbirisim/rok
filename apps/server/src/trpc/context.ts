import { matchLocale, negotiateLocale } from '@rok/shared';
import type { CreateFastifyContextOptions } from '@trpc/server/adapters/fastify';
import type { Services } from '../services';
import type { Context } from './init';

/**
 * Resolves the caller. HTTP requests authenticate only with `Authorization: Bearer` (tRPC would
 * also read connectionParams from the URL there, which ends up in logs). WebSocket connections
 * send the token in their first message (wsLink `connectionParams`), since browsers can't set
 * headers on WebSockets. The adapter gives WebSockets the raw IncomingMessage (no `.raw`). The language
 * comes the same way: `Accept-Language` over HTTP, connectionParams `locale` on a socket.
 */
export function createContextFactory(services: Services) {
  return async ({ req, info }: CreateFastifyContextOptions): Promise<Context> => {
    const isWebSocket = !('raw' in req);
    const header = req.headers.authorization;
    const token = isWebSocket ? (info.connectionParams?.token ?? null) : header?.startsWith('Bearer ') ? header.slice(7) : null;
    const userId = token ? await services.tokens.verify(token) : null;
    const languages = req.headers['accept-language'];
    const locale = (isWebSocket ? matchLocale(info.connectionParams?.locale) : null) ?? negotiateLocale(languages);
    return { user: userId ? services.users.get(userId) : null, services, locale };
  };
}
