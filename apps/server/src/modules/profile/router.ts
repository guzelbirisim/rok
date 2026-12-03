import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { publicProcedure, router } from '../../trpc/init';

export const profileRouter = router({
  /** Anyone's public profile: chess.com link, records and recent activity. */
  summary: publicProcedure.input(z.object({ userId: z.string().min(1).max(32) })).query(({ ctx, input }) => {
    const summary = ctx.services.profile.summary(input.userId);
    if (!summary) throw new TRPCError({ code: 'NOT_FOUND', message: 'User not found' });
    return summary;
  }),
});
