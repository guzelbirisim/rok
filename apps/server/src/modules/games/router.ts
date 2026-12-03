import { type GameOrigin, saveGameInputSchema } from '@chessdc/shared';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

const originSchema = z.enum(['live', 'computer', 'import', 'daily'] satisfies GameOrigin[]);

export const gamesRouter = router({
  /** One stored game; public so shared links work for anyone. */
  get: publicProcedure.input(z.object({ id: z.string().min(1).max(32) })).query(({ ctx, input }) => {
    const game = ctx.services.games.get(input.id);
    if (!game) throw new TRPCError({ code: 'NOT_FOUND', message: 'Game not found' });
    return game;
  }),

  /** A user's games, newest first. Defaults to the caller. */
  list: authedProcedure
    .input(
      z.object({
        userId: z.string().min(1).max(32).optional(),
        limit: z.number().int().min(1).max(100).default(30),
        cursor: z.string().max(80).optional(),
        /** Only games from this source. */
        origin: originSchema.optional(),
      }),
    )
    .query(({ ctx, input }) => {
      const page = ctx.services.games.listForUser(input.userId ?? ctx.user.id, input.limit, input.cursor, input.origin);
      return { items: page.games, nextCursor: page.nextCursor };
    }),

  /** Store a game played outside the server (in-browser computer, PGN import). */
  save: authedProcedure.input(saveGameInputSchema).mutation(({ ctx, input }) => {
    const game = ctx.services.games.saveFromPgn(ctx.user, input);
    return { id: game.id };
  }),
});
