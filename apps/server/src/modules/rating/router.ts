import { RATING_POOLS } from '@rok/rules';
import { z } from 'zod';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

const idSchema = z.string().min(1).max(32);
const poolSchema = z.enum(RATING_POOLS);

export const ratingRouter = router({
  /** Your own estimated rating. Private: there is no way to ask for someone else's. */
  estimate: authedProcedure.query(({ ctx }) => ctx.services.rating.estimate(ctx.user.id)),

  /** Anyone's ratings from rated games, with the graph; public like the rest of a profile. */
  player: publicProcedure.input(z.object({ userId: idSchema })).query(({ ctx, input }) => ctx.services.ladder.player(input.userId)),

  /** Ratings at one speed for the people at a board. */
  current: publicProcedure
    .input(z.object({ userIds: z.array(idSchema).min(1).max(8), pool: poolSchema }))
    .query(({ ctx, input }) => ctx.services.ladder.current(input.userIds, input.pool)),

  /** What a stored game did to both players' ratings; null when it wasn't rated. */
  game: publicProcedure.input(z.object({ id: idSchema })).query(({ ctx, input }) => ctx.services.ladder.game(input.id)),

  /** The leaderboard at one speed. */
  board: authedProcedure
    .input(z.object({ scope: z.enum(['guild', 'global']), pool: poolSchema }))
    .query(({ ctx, input }) => ctx.services.ladder.board(ctx.user, input.scope, input.pool)),
});
