import { chesscomImportInputSchema, chesscomMonthInputSchema, chesscomUsernameInputSchema } from '@chessdc/shared';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

export const chesscomRouter = router({
  /** The caller's linked account and any code still waiting to be verified. */
  link: authedProcedure.query(({ ctx }) => ctx.services.chesscom.linkStatus(ctx.user.id)),

  /** Get a code to put in the chess.com profile Location field. */
  linkStart: authedProcedure
    .input(chesscomUsernameInputSchema)
    .mutation(({ ctx, input }) => ctx.services.chesscom.linkStart(ctx.user.id, input.username)),

  /** Links the account once the code shows up on chess.com. */
  linkVerify: authedProcedure.mutation(({ ctx }) => ctx.services.chesscom.linkVerify(ctx.user.id)),

  unlink: authedProcedure.mutation(({ ctx }) => {
    ctx.services.chesscom.unlink(ctx.user.id);
  }),

  /** Profile and ratings of any chess.com player. */
  player: publicProcedure.input(chesscomUsernameInputSchema).query(({ ctx, input }) => ctx.services.chesscom.player(input.username)),

  /** Months with games, newest first. */
  archives: publicProcedure
    .input(chesscomUsernameInputSchema)
    .query(async ({ ctx, input }) => ({ months: await ctx.services.chesscom.archives(input.username) })),

  /** One month of games, newest first; `importedId` is set for games the caller imported. */
  games: publicProcedure
    .input(chesscomMonthInputSchema)
    .query(({ ctx, input }) => ctx.services.chesscom.monthGames(ctx.user?.id ?? null, input)),

  import: authedProcedure
    .input(chesscomImportInputSchema)
    .mutation(({ ctx, input }) => ctx.services.chesscom.importGame(ctx.user.id, input)),
});
