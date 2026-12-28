import {
  DEFAULT_LOCALE,
  dailyHistoryInputSchema,
  dailyLeaderboardInputSchema,
  dailyMoveInputSchema,
  dailyQuestInputSchema,
  dailyRecapMomentInputSchema,
  dailyRecapUrlInputSchema,
  dailyReminderInputSchema,
  dailyRunInputSchema,
  dailyStarBoardInputSchema,
} from '@rok/shared';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

export const dailyRouter = router({
  /** Today's quest, plus your attempt and streak when signed in. */
  today: publicProcedure.query(({ ctx }) => ctx.services.daily.today(ctx.user)),

  /** Starts your attempt at today's quest (returns it unchanged if already running). */
  start: authedProcedure.mutation(({ ctx }) => ctx.services.daily.start(ctx.user)),

  /** One day's quest, today's or an older one, with your runs of it. */
  quest: authedProcedure.input(dailyQuestInputSchema).query(({ ctx, input }) => ctx.services.daily.quest(ctx.user, input.number)),

  /** Starts a practice run (returns the one already running): of a past quest, or of today's once you finished it. It counts for nothing. */
  practice: authedProcedure.input(dailyQuestInputSchema).mutation(({ ctx, input }) => ctx.services.daily.practice(ctx.user, input.number)),

  /** One of your runs as it stands: a finished one gets its stars and move quality seconds after it ends. */
  run: authedProcedure.input(dailyRunInputSchema).query(({ ctx, input }) => ctx.services.daily.run(ctx.user, input)),

  /**
   * Plays your move in attempt #`number`; the computer answers in the same call. `ply` = moves
   * already on the board. CONFLICT when that attempt is over or the board moved on.
   */
  move: authedProcedure
    .input(dailyMoveInputSchema)
    .mutation(({ ctx, input }) => ctx.services.daily.move(ctx.user, input, input.uci, input.ply)),

  /** Gives up a run (the first one counts as a fail). CONFLICT when it is already over. */
  resign: authedProcedure.input(dailyRunInputSchema).mutation(({ ctx, input }) => ctx.services.daily.resign(ctx.user, input)),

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

  /** Whether Rok messages you on Discord before your streak ends. */
  reminder: authedProcedure.query(({ ctx }) => ({ on: ctx.services.daily.reminders.isOn(ctx.user.id) })),

  /** Turns that on or off. Turning it on sends a first message; PRECONDITION_FAILED when Discord won't deliver it. */
  setReminder: authedProcedure.input(dailyReminderInputSchema).mutation(async ({ ctx, input }) => ({
    on: await ctx.services.daily.reminders.set(ctx.user.id, input.on, ctx.locale ?? DEFAULT_LOCALE),
  })),
});
