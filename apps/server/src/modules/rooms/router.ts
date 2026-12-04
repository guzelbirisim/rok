import { type RoomBoards, type RoomSnapshot, roomRefSchema } from '@rok/shared';
import { z } from 'zod';
import { roomTopic } from '../../platform/rooms';
import { memberRoom } from '../../sessions/service';
import { authedProcedure, router } from '../../trpc/init';

export const roomsRouter = router({
  /**
   * Join a room and follow it. The caller is present in the room for as long as this
   * subscription is open; every change yields a fresh full snapshot.
   */
  watch: authedProcedure.input(z.object({ room: roomRefSchema })).subscription(async function* ({
    ctx,
    input,
    signal,
  }): AsyncGenerator<RoomSnapshot> {
    const { rooms, events } = ctx.services;
    const room = await rooms.resolve(ctx.user, input.room, signal);
    // The client may have gone away while Discord verified membership.
    if (signal?.aborted) return;
    // Registered before the first yield, so changes made meanwhile aren't missed.
    const changes = events.changes(roomTopic(room.id), signal);
    const leave = rooms.enter(room, ctx.user);
    try {
      const first = rooms.snapshot(room.id);
      if (first) yield first;
      for await (const _ of changes) {
        const snapshot = rooms.snapshot(room.id);
        if (snapshot) yield snapshot;
      }
    } finally {
      changes.close();
      leave();
    }
  }),

  /**
   * Mini boards of every game being played in the room, for Watch all and the minis beside your own
   * game. Spectator-safe and throttled; the caller must already be in the room (hold `watch`).
   */
  watchBoards: authedProcedure.input(z.object({ room: roomRefSchema })).subscription(async function* ({
    ctx,
    input,
    signal,
  }): AsyncGenerator<RoomBoards> {
    const room = memberRoom(ctx.services.rooms, ctx.user.id, input.room);
    yield* ctx.services.roomBoards.watch(room.id, signal);
  }),
});
