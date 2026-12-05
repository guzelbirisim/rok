import {
  dailyHistoryInputSchema,
  dailyLeaderboardInputSchema,
  dailyMoveInputSchema,
  dailyRecapMomentInputSchema,
  dailyRecapUrlInputSchema,
  dailyResignInputSchema,
  dailyStarBoardInputSchema,
} from '@rok/shared';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

export const dailyRouter = router({
  /** Today's quest, plus your attempt and streak when signed in. */
  today: publicProcedure.query(({ ctx }) => ctx.services.daily.today(ctx.user)),

  /** Starts your attempt at today's quest (returns it unchanged if already running). */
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

  /**
   * A day's board for your current Discord server ('guild') or everyone ('global'): top rows plus
   * your rank, who is still playing, and the server streak. Results stay hidden until you finish that day.
   */
  leaderboard: authedProcedure
    .input(dailyLeaderboardInputSchema)
    .query(({ ctx, input }) => ctx.services.daily.boards.leaderboard(ctx.user, input.scope, input.number)),

  /** Stars per player this week (Monday to Sunday UTC, or `weeksAgo` back) or all time, with the server streak. */
  starBoard: authedProcedure
    .input(dailyStarBoardInputSchema)
    .query(({ ctx, input }) => ctx.services.daily.boards.starBoard(ctx.user, input.scope, input.period, input.weeksAgo)),

  /** Your quests day by day (missed days included) and lifetime stats. */
  history: authedProcedure
    .input(dailyHistoryInputSchema)
    .query(({ ctx, input }) => ctx.services.daily.boards.history(ctx.user, input.days)),

  /** Signed URL of a day's recap image (800x418 PNG). FORBIDDEN until you may see that day's results. */
  recapUrl: authedProcedure
    .input(dailyRecapUrlInputSchema)
    .query(({ ctx, input }) => ctx.services.daily.recapUrl(ctx.user, input.number, input.scope, ctx.locale)),

  /**
   * A day's recap uploaded for Discord's share dialog (inside the Activity, with your Discord access
   * token); you pick where it goes. Returns its Discord CDN URL. One per 10 s.
   */
  recapMoment: authedProcedure
    .input(dailyRecapMomentInputSchema)
    .mutation(({ ctx, input }) => ctx.services.daily.recapMoment(ctx.user, input, ctx.locale)),
});
