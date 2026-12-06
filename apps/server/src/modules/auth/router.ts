import type { ActivityAuthResult } from '@rok/shared';
import { z } from 'zod';
import { UserError } from '../../i18n';
import { DiscordApiError } from '../../platform/discord';
import { callerKey, tooManyRequests } from '../../platform/limits';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

export const authRouter = router({
  /**
   * Activity sign-in: the client got `code` from discordSdk.commands.authorize(). Failed exchanges count against
   * the caller's address, so made-up codes can't keep Discord busy; good ones cost nothing (many players share
   * the few addresses of Discord's proxy).
   */
  activity: publicProcedure
    .input(z.object({ code: z.string().min(1).max(200) }))
    .mutation(async ({ ctx, input }): Promise<ActivityAuthResult> => {
      const { discord, users, tokens, launches, limits } = ctx.services;
      const key = callerKey(null, ctx.ip);
      if (!limits.available('signInFailures', key)) throw tooManyRequests();
      try {
        const { access_token } = await discord.exchangeCode(input.code);
        const user = users.upsertFromDiscord(await discord.getCurrentUser(access_token));
        const launchPath = launches.take(user.id);
        return { accessToken: access_token, token: await tokens.sign(user.id), user, ...(launchPath ? { launchPath } : {}) };
      } catch (err) {
        if (err instanceof DiscordApiError) {
          limits.take('signInFailures', key);
          throw new UserError('UNAUTHORIZED', /*i18n*/ 'Discord sign-in failed, try again', undefined, { cause: err });
        }
        throw err;
      }
    }),

  me: authedProcedure.query(({ ctx }) => ctx.user),
});
