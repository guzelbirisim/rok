import { DEFAULT_LOCALE, type Locale, type PublicUser } from '@rok/shared';
import { initTRPC } from '@trpc/server';
import { ZodError } from 'zod';
import { i18nFor, UserError } from '../i18n';
import { metrics } from '../platform/metrics';
import type { Services } from '../services';

export interface Context {
  user: PublicUser | null;
  services: Services;
  /** The caller's language (Accept-Language, or the socket's connectionParams). Test callers leave it out: English. */
  locale?: Locale;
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

export const publicProcedure = t.procedure.use(timed);

/** Procedures that need a signed-in user; `ctx.user` is non-null inside. */
export const authedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new UserError('UNAUTHORIZED', /*i18n*/ 'Sign in first');
  return next({ ctx: { ...ctx, user: ctx.user } });
});
