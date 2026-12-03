import { sharePostGameInputSchema } from '@chessdc/shared';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';

// View Channel, Send Messages, Embed Links, Attach Files.
const BOT_PERMISSIONS = 1024 + 2048 + 16384 + 32768;

export const shareRouter = router({
  /** Where shared links point (the website, also from inside Discord) and how to add the bot to a server. */
  info: publicProcedure.query(({ ctx }) => {
    const invite = new URL('https://discord.com/oauth2/authorize');
    invite.search = new URLSearchParams({
      client_id: ctx.services.env.DISCORD_CLIENT_ID,
      scope: 'bot',
      permissions: String(BOT_PERMISSIONS),
    }).toString();
    return { publicUrl: ctx.services.share.origin, botInviteUrl: invite.toString() };
  }),

  /** Bot posts the game into the Discord channel of a room the caller is in. Max one post per 10 s. */
  postGame: authedProcedure.input(sharePostGameInputSchema).mutation(async ({ ctx, input }) => {
    await ctx.services.share.postGame(ctx.user, input);
  }),
});
