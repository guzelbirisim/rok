import { type ChallengeView, roomRefSchema } from '@chessdc/shared';
import { z } from 'zod';
import { modeSetupSchema } from '../../sessions/router';
import { memberRoom } from '../../sessions/service';
import { authedProcedure, router } from '../../trpc/init';

const byId = z.object({ id: z.string().min(1).max(32) });

export const lobbyRouter = router({
  /** Challenge a room member (`to`), or anyone in the room (`to: null`), to a 1v1 game. */
  challenge: authedProcedure
    .input(z.object({ room: roomRefSchema, to: z.string().min(1).max(32).nullable(), setup: modeSetupSchema }))
    .mutation(({ ctx, input }): ChallengeView => {
      const { lobby, rooms } = ctx.services;
      return lobby.challenge(ctx.user, memberRoom(rooms, ctx.user.id, input.room), input.to, input.setup);
    }),

  /** Starts the game; the challenger finds it in the room's live list by `challengeId`. */
  accept: authedProcedure.input(byId).mutation(({ ctx, input }) => ctx.services.lobby.accept(ctx.user, input.id)),

  decline: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.lobby.decline(ctx.user, input.id);
  }),

  cancel: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.lobby.cancel(ctx.user, input.id);
  }),
});
