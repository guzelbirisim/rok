import { type MaintainView, REPORT_REASONS, reportSchema, SUSPEND_DAYS } from '@rok/shared';
import { z } from 'zod';
import { UserError } from '../../i18n';
import { callerKey, tooManyToday } from '../../platform/limits';
import { authedProcedure, limited, router } from '../../trpc/init';

const aboutUser = z.object({ userId: z.string().min(1).max(32) });

export const safetyRouter = router({
  /** The people you blocked. */
  blocked: authedProcedure.query(({ ctx }) => ctx.services.safety.blocked(ctx.user.id)),

  block: authedProcedure.input(aboutUser).mutation(({ ctx, input }) => {
    ctx.services.safety.block(ctx.user.id, input.userId);
  }),

  unblock: authedProcedure.input(aboutUser).mutation(({ ctx, input }) => {
    ctx.services.safety.unblock(ctx.user.id, input.userId);
  }),

  /** You read a warning from the maintainers. */
  seenWarning: authedProcedure.input(z.object({ id: z.number().int() })).mutation(({ ctx, input }) => {
    ctx.services.safety.seenWarning(ctx.user.id, input.id);
  }),

  /** Tells the maintainers about a player; only fixed reasons, no text. */
  report: authedProcedure
    .use(limited('report'))
    .input(reportSchema)
    .mutation(({ ctx, input }) => {
      const { limits, safety } = ctx.services;
      if (!limits.takeDistinct('reported', callerKey(ctx.user.id, ctx.ip), [input.userId])) throw tooManyToday();
      safety.report(ctx.user, input);
    }),
});

/** Only the Discord ids in MAINTAINER_IDS; for anyone else these calls don't exist. */
const maintainerProcedure = authedProcedure.use(({ ctx, next }) => {
  if (!ctx.services.safety.isMaintainer(ctx.user.id)) throw new UserError('NOT_FOUND', /*i18n*/ 'Page not found');
  return next();
});

export const maintainRouter = router({
  overview: maintainerProcedure.query(({ ctx }): MaintainView => {
    const { safety, matchmaking } = ctx.services;
    return {
      matchmakingOn: safety.matchmakingOn,
      stats: matchmaking.stats(),
      reported: safety.reported(),
      suspended: safety.suspended(),
    };
  }),

  setMatchmaking: maintainerProcedure.input(z.object({ on: z.boolean() })).mutation(({ ctx, input }) => {
    ctx.services.safety.setMatchmaking(input.on);
  }),

  /** Nothing wrong: closes the open reports about a player. */
  dismiss: maintainerProcedure.input(aboutUser).mutation(({ ctx, input }) => {
    ctx.services.safety.closeReports(input.userId);
  }),

  /** A friendly word instead of a suspension: they see it the next time Rok is open. */
  warn: maintainerProcedure.input(aboutUser.extend({ reason: z.enum(REPORT_REASONS) })).mutation(({ ctx, input }) => {
    ctx.services.safety.warn(ctx.user, input.userId, input.reason);
  }),

  suspend: maintainerProcedure
    .input(aboutUser.extend({ days: z.literal(SUSPEND_DAYS).nullable(), reason: z.enum(REPORT_REASONS) }))
    .mutation(({ ctx, input }) => {
      ctx.services.safety.suspend(ctx.user, input.userId, input.days, input.reason);
    }),

  lift: maintainerProcedure.input(aboutUser).mutation(({ ctx, input }) => {
    ctx.services.safety.lift(input.userId);
  }),
});
