import type { PublicUser } from '@chessdc/shared';
import { initTRPC, TRPCError } from '@trpc/server';
import { ZodError } from 'zod';
import type { Services } from '../services';

export interface Context {
  user: PublicUser | null;
  services: Services;
}

const t = initTRPC.context<Context>().create({
  // Never send stacks: this module loads before .env sets NODE_ENV, so tRPC's default can't be trusted.
  isDev: false,
  errorFormatter({ shape, error }) {
    // tRPC wraps anything that isn't a TRPCError and copies the cause's message (e.g. an upstream
    // response body). Mask those; deliberate TRPCErrors keep their friendly text. app.ts logs the original.
    const unexpected = error.code === 'INTERNAL_SERVER_ERROR' && error.cause !== undefined && error.message === error.cause.message;
    const message = unexpected ? 'Something went wrong on our side. Try again.' : shape.message;
    return { ...shape, message, data: { ...shape.data, zodIssues: error.cause instanceof ZodError ? error.cause.issues : undefined } };
  },
});

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;
export const publicProcedure = t.procedure;

/** Procedures that need a signed-in user; `ctx.user` is non-null inside. */
export const authedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sign in first' });
  return next({ ctx: { ...ctx, user: ctx.user } });
});
