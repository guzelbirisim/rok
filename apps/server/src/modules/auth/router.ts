import type { ActivityAuthResult } from '@chessdc/shared';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { DiscordApiError } from '../../platform/discord';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

export const authRouter = router({
  /** Activity sign-in: the client got `code` from discordSdk.commands.authorize(). */
  activity: publicProcedure
    .input(z.object({ code: z.string().min(1).max(200) }))
    .mutation(async ({ ctx, input }): Promise<ActivityAuthResult> => {
      const { discord, users, tokens } = ctx.services;
      try {
        const { access_token } = await discord.exchangeCode(input.code);
        const user = users.upsertFromDiscord(await discord.getCurrentUser(access_token));
        return { accessToken: access_token, token: await tokens.sign(user.id), user };
      } catch (err) {
        if (err instanceof DiscordApiError)
          throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Discord sign-in failed, try again', cause: err });
        throw err;
      }
    }),

  me: authedProcedure.query(({ ctx }) => ctx.user),
});
