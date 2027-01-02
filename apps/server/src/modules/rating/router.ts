import { RATING_POOLS, ratingPool } from '@rok/rules';
import { ratedClock } from '@rok/shared';
import { z } from 'zod';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

const idSchema = z.string().min(1).max(32);
const poolSchema = z.enum(RATING_POOLS);
/** 'guild': the Discord server the caller is in now. */
const scopeSchema = z.enum(['guild', 'global']);

export const ratingRouter = router({
  /** Your own estimated rating. Private: there is no way to ask for someone else's. */
  estimate: authedProcedure.query(({ ctx }) => ctx.services.rating.estimate(ctx.user.id)),

  /** Anyone's ratings from rated games, with the graph; public like the rest of a profile. */
  player: publicProcedure
    .input(z.object({ userId: idSchema, scope: scopeSchema.default('global') }))
    .query(({ ctx, input }) => ctx.services.ladder.player(ctx.user, input.userId, input.scope)),

  /** One speed's rating game by game, for the big graph. */
  history: publicProcedure
    .input(z.object({ userId: idSchema, scope: scopeSchema, pool: poolSchema }))
    .query(({ ctx, input }) => ctx.services.ladder.history(ctx.user, input.userId, input.scope, input.pool)),

  /**
   * The players' ratings at a rated game's speed, by user id: the ones of the Discord server it is played in, else
   * the overall ones. Empty for a casual game.
   */
  seats: publicProcedure.input(z.object({ sessionId: idSchema })).query(({ ctx, input }) => {
    const { sessions, ladder } = ctx.services;
    const view = sessions.view(input.sessionId, null);
    const clock = view.mode === 'standard' ? ratedClock(view.config) : null;
    if (!clock) return {};
    const userIds = view.seats.flatMap((s) => s.user?.id ?? []);
    return ladder.current(userIds, ratingPool(clock), sessions.guildOf(input.sessionId));
  }),

  /** What a stored game did to both players' ratings; null when it wasn't rated. */
  game: publicProcedure.input(z.object({ id: idSchema })).query(({ ctx, input }) => ctx.services.ladder.game(input.id)),

  /** The leaderboard at one speed. */
  board: authedProcedure
    .input(z.object({ scope: scopeSchema, pool: poolSchema }))
    .query(({ ctx, input }) => ctx.services.ladder.board(ctx.user, input.scope, input.pool)),
});
