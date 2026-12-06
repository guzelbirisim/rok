import { type ChallengeView, type PeoplePage, peopleInputSchema, roomRefSchema } from '@rok/shared';
import { z } from 'zod';
import { roomTopic } from '../../platform/rooms';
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

  /**
   * The room's people as the caller sees them: a window (`limit`) of one filter and search, with the people
   * that matter to the caller pinned on top. Sent again when the window changes (room changes are throttled);
   * the caller must already be in the room (hold `rooms.watch`).
   */
  people: authedProcedure
    .input(peopleInputSchema.extend({ room: roomRefSchema }))
    .subscription(async function* ({ ctx, input, signal }): AsyncGenerator<PeoplePage> {
      const { lobby, rooms, games, events } = ctx.services;
      const room = memberRoom(rooms, ctx.user.id, input.room);
      const changes = events.changes(roomTopic(room.id), signal);
      // Who you played lately doesn't change while you look at the list.
      const recent = new Set(games.recentOpponents(ctx.user.id));
      let sent: string | null = null;
      try {
        for (;;) {
          if (!rooms.isMember(room.id, ctx.user.id)) return;
          const page = lobby.peoplePage(room.id, ctx.user, input, recent);
          const json = JSON.stringify(page);
          if (json !== sent) {
            sent = json;
            yield page;
          }
          if ((await changes.next()).done) return;
          await ctx.connection?.writable(signal);
        }
      } finally {
        changes.close();
      }
    }),
});
