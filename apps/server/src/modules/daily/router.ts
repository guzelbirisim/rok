import { dailyLeaderboardInputSchema, dailyMoveInputSchema, dailyResignInputSchema } from '@chessdc/shared';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

export const dailyRouter = router({
  /** Today's challenge, plus your attempt and streak when signed in. */
  today: publicProcedure.query(({ ctx }) => ctx.services.daily.today(ctx.user)),

  /** Starts your attempt at today's challenge (returns it unchanged if already running). */
  start: authedProcedure.mutation(({ ctx }) => ctx.services.daily.start(ctx.user)),

  /**
   * Plays your move in attempt #`number`; the computer answers in the same call. `ply` = moves
   * already on the board. CONFLICT when that attempt is over or the board moved on.
   */
  move: authedProcedure
    .input(dailyMoveInputSchema)
    .mutation(({ ctx, input }) => ctx.services.daily.move(ctx.user, input.number, input.uci, input.ply)),

  /** Gives up attempt #`number` (counts as a fail). CONFLICT when it is already over. */
  resign: authedProcedure.input(dailyResignInputSchema).mutation(({ ctx, input }) => ctx.services.daily.resign(ctx.user, input.number)),

  /** A day's ranking, for your current Discord server ('guild') or everyone ('global'): top rows plus your rank. */
  leaderboard: authedProcedure
    .input(dailyLeaderboardInputSchema)
    .query(({ ctx, input }) => ctx.services.daily.leaderboard(ctx.user, input.scope, input.number)),
});
