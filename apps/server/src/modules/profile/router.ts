import { z } from 'zod';
import { UserError } from '../../i18n';
import { publicProcedure, router } from '../../trpc/init';

export const profileRouter = router({
  /** Anyone's public profile: chess.com link, records and recent activity. */
  summary: publicProcedure.input(z.object({ userId: z.string().min(1).max(32) })).query(({ ctx, input }) => {
    const viewerGuild = ctx.user ? ctx.services.rooms.guildOf(ctx.user.id) : null;
    const summary = ctx.services.profile.summary(input.userId, viewerGuild);
    if (!summary) throw new UserError('NOT_FOUND', /*i18n*/ 'User not found');
    return summary;
  }),
});
