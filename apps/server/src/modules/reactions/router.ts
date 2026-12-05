import { type ReactionView, sendReactionSchema } from '@rok/shared';
import { z } from 'zod';
import { authedProcedure, router } from '../../trpc/init';

export const reactionsRouter = router({
  /** Emoji reactions in a game, as they happen (nothing earlier). Open it to be able to send. */
  watch: authedProcedure.input(z.object({ sessionId: z.string().min(1).max(32) })).subscription(async function* ({
    ctx,
    input,
    signal,
  }): AsyncGenerator<ReactionView> {
    ctx.services.sessions.assertExists(input.sessionId);
    yield* ctx.services.reactions.watch(input.sessionId, ctx.user, signal);
  }),

  /** Throw an emote to everyone watching the game. Rate limited per sender. */
  send: authedProcedure.input(sendReactionSchema).mutation(({ ctx, input }) => {
    ctx.services.reactions.send(ctx.user, input);
  }),
});
