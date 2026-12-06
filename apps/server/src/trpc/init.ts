import { DEFAULT_LOCALE, type Locale, type PublicUser } from '@rok/shared';
import { initTRPC } from '@trpc/server';
import { ZodError } from 'zod';
import { i18nFor, UserError } from '../i18n';
import type { Connection } from '../platform/connection';
import { callerKey, MAX_SUBSCRIPTIONS_PER_SOCKET, type QuotaName, tooManyRequests } from '../platform/limits';
import { metrics } from '../platform/metrics';
import type { Services } from '../services';

export interface Context {
  user: PublicUser | null;
  services: Services;
  /** The caller's language (Accept-Language, or the socket's connectionParams). Test callers leave it out: English. */
  locale?: Locale;
  /** The caller's WebSocket, shared by its subscriptions; absent over HTTP and in test callers. */
  connection?: Connection;
  /** The client's address as the trusted proxies saw it (`clientIp`), for rate limits; absent in test callers. */
  ip?: string;
}

const t = initTRPC.context<Context>().create({
  // Never send stacks: this module loads before .env sets NODE_ENV, so tRPC's default can't be trusted.
  isDev: false,
  errorFormatter({ shape, error, ctx }) {
    const locale = ctx?.locale ?? DEFAULT_LOCALE;
    const i18n = i18nFor(locale);
    // tRPC wraps anything that isn't a TRPCError and copies the cause's message (e.g. an upstream
    // response body). Mask those; deliberate TRPCErrors keep their friendly text. app.ts logs the original.
    const unexpected = error.code === 'INTERNAL_SERVER_ERROR' && error.cause !== undefined && error.message === error.cause.message;
    const message = unexpected
      ? i18n._('Something went wrong on our side. Try again.')
      : error instanceof UserError
        ? error.localized(locale)
        : shape.message;
    return { ...shape, message, data: { ...shape.data, zodIssues: error.cause instanceof ZodError ? error.cause.issues : undefined } };
  },
});

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;

/** Times every call for /metrics, by procedure and result code. */
const timed = t.middleware(async ({ path, type, next }) => {
  const start = performance.now();
  const result = await next();
  metrics.trpc(path, type, result.ok ? 'OK' : result.error.code, (performance.now() - start) / 1000);
  return result;
});

/** Feeds open on each socket, held to MAX_SUBSCRIPTIONS_PER_SOCKET. */
const openFeeds = new WeakMap<Connection, number>();

/** Caps a socket's open subscriptions, so one connection can't hold an unbounded number of feeds. */
const feedCap = t.middleware(async ({ ctx, type, signal, next }) => {
  const { connection } = ctx;
  if (type !== 'subscription' || !connection) return next();
  const open = openFeeds.get(connection) ?? 0;
  if (open >= MAX_SUBSCRIPTIONS_PER_SOCKET) {
    metrics.rateLimited('feedsPerSocket');
    throw tooManyRequests();
  }
  openFeeds.set(connection, open + 1);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    openFeeds.set(connection, (openFeeds.get(connection) ?? 1) - 1);
  };
  // A stop or the socket closing aborts the signal (even before the feed started); a feed that ends by itself returns.
  signal?.addEventListener('abort', release, { once: true });
  const result = await next();
  if (!result.ok || !isAsyncIterable(result.data)) {
    release();
    return result;
  }
  return { ...result, data: releasing(result.data, release) };
});

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value;
}

async function* releasing<T>(feed: AsyncIterable<T>, release: () => void): AsyncGenerator<T> {
  try {
    yield* feed;
  } finally {
    release();
  }
}

export const publicProcedure = t.procedure.use(timed).use(feedCap);

/** Spends one call of the caller's `name` quota (by user, else by address); 429 when it's used up. */
export function limited(name: QuotaName) {
  return t.middleware(({ ctx, next }) => {
    if (!ctx.services.limits.take(name, callerKey(ctx.user?.id, ctx.ip))) throw tooManyRequests();
    return next();
  });
}

/** Procedures that need a signed-in user; `ctx.user` is non-null inside. */
export const authedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new UserError('UNAUTHORIZED', /*i18n*/ 'Sign in first');
  return next({ ctx: { ...ctx, user: ctx.user } });
});
