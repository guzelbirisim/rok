import { shareGameMomentInputSchema } from '@rok/shared';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

export const shareRouter = router({
  /** Where shared links point (the website, also from inside Discord). */
  info: publicProcedure.query(({ ctx }) => ({ publicUrl: ctx.services.share.origin })),

  /**
   * The game's board picture uploaded for Discord's share dialog (inside the Activity, with your
   * Discord access token); you pick where it goes. Returns its Discord CDN URL. One per 10 s.
   */
  gameMoment: authedProcedure
    .input(shareGameMomentInputSchema)
    .mutation(({ ctx, input }) => ctx.services.share.gameMoment(ctx.user, input)),
});
