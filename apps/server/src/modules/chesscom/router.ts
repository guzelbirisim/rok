import {
  chesscomImportInputSchema,
  chesscomLinkVerifyInputSchema,
  chesscomMonthInputSchema,
  chesscomUsernameInputSchema,
} from '@rok/shared';
import { authedProcedure, limited, publicProcedure, router } from '../../trpc/init';

// Everything that reaches chess.com is limited per caller: the queue to chess.com is shared with everyone.
const chesscomCall = publicProcedure.use(limited('chesscom'));
const authedChesscomCall = authedProcedure.use(limited('chesscom'));

export const chesscomRouter = router({
  /** The caller's linked account and any code still waiting to be verified. */
  link: authedProcedure.query(({ ctx }) => ctx.services.chesscom.linkStatus(ctx.user.id)),

  /** The code to put in the chess.com profile Location field; always the same for this user and account. */
  linkStart: authedChesscomCall
    .input(chesscomUsernameInputSchema)
    .mutation(({ ctx, input }) => ctx.services.chesscom.linkStart(ctx.user.id, input.username)),

  /** Links the account once the code shows up on chess.com. */
  linkVerify: authedChesscomCall
    .input(chesscomLinkVerifyInputSchema)
    .mutation(({ ctx, input }) => ctx.services.chesscom.linkVerify(ctx.user.id, input?.username)),

  unlink: authedProcedure.mutation(({ ctx }) => {
    ctx.services.chesscom.unlink(ctx.user.id);
  }),

  /** Profile and ratings of any chess.com player. */
  player: chesscomCall.input(chesscomUsernameInputSchema).query(({ ctx, input }) => ctx.services.chesscom.player(input.username)),

  /** Months with games, newest first. */
  archives: chesscomCall
    .input(chesscomUsernameInputSchema)
    .query(async ({ ctx, input }) => ({ months: await ctx.services.chesscom.archives(input.username) })),

  /** One month of games, newest first; `importedId` is set for games the caller imported. */
  games: chesscomCall
    .input(chesscomMonthInputSchema)
    .query(({ ctx, input }) => ctx.services.chesscom.monthGames(ctx.user?.id ?? null, input)),

  import: authedChesscomCall
    .input(chesscomImportInputSchema)
    .mutation(({ ctx, input }) => ctx.services.chesscom.importGame(ctx.user.id, input)),
});
