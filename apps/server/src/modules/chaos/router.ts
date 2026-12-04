import { chaosQueueSetupSchema, roomRefSchema } from '@rok/shared';
import { z } from 'zod';
import { memberRoom } from '../../sessions/service';
import { authedProcedure, router } from '../../trpc/init';

const inRoom = z.object({ room: roomRefSchema });

/** Winner stays: the room's line of Chaos duels (see ChaosQueueService). Returns the room's queue. */
export const chaosRouter = router({
  /** Gets in line; `setup` only counts when you're the first one in. */
  join: authedProcedure.input(inRoom.extend({ setup: chaosQueueSetupSchema.optional() })).mutation(({ ctx, input }) => {
    const { chaosQueue, rooms } = ctx.services;
    return chaosQueue.join(ctx.user, memberRoom(rooms, ctx.user.id, input.room), input.setup);
  }),

  leave: authedProcedure.input(inRoom).mutation(({ ctx, input }) => {
    const { chaosQueue, rooms } = ctx.services;
    return chaosQueue.leave(ctx.user, memberRoom(rooms, ctx.user.id, input.room).id);
  }),

  /** New settings for the next duels; anyone in line may change them. */
  setup: authedProcedure.input(inRoom.extend({ setup: chaosQueueSetupSchema })).mutation(({ ctx, input }) => {
    const { chaosQueue, rooms } = ctx.services;
    return chaosQueue.configure(ctx.user, memberRoom(rooms, ctx.user.id, input.room).id, input.setup);
  }),
});
