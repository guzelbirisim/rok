import { type RoomBoards, type RoomSnapshot, roomIdOf, roomRefSchema, type WatchIndex, watchBoardsInputSchema } from '@rok/shared';
import { z } from 'zod';
import { tooManyRequests } from '../../platform/limits';
import { roomTopic } from '../../platform/rooms';
import { memberRoom } from '../../sessions/service';
import { authedProcedure, router } from '../../trpc/init';

const roomInput = z.object({ room: roomRefSchema });

export const roomsRouter = router({
  /**
   * Join a room and follow it. The caller is present in the room for as long as this
   * subscription is open; every change yields a fresh full snapshot (throttled by room size).
   */
  watch: authedProcedure.input(roomInput).subscription(async function* ({ ctx, input, signal }): AsyncGenerator<RoomSnapshot> {
    const { rooms, events, limits, communities } = ctx.services;
    // Rooms the user hasn't been in lately are limited: a Discord one costs bot-token lookups, a website one
    // could be guessed at by trying codes.
    if (!limits.takeNew('newRoom', `user:${ctx.user.id}`, roomIdOf(input.room))) throw tooManyRequests();
    const room = await rooms.resolve(ctx.user, input.room, signal);
    // The client may have gone away while Discord verified membership.
    if (signal?.aborted) return;
    // Where Rok is used, for the owner (at most one small write; Discord lookups happen later, elsewhere).
    communities.seenRoom(room);
    // Registered before the first yield, so changes made meanwhile aren't missed.
    const changes = events.changes(roomTopic(room.id), signal);
    const leave = rooms.enter(room, ctx.user);
    try {
      // A page from an older build hears `server.hello` (and reloads) before it gets data shaped by this one.
      await ctx.connection?.afterHello(signal);
      let sent = rooms.version(room.id);
      const first = rooms.snapshotFor(room.id, ctx.user.id);
      if (first) yield first;
      for await (const _ of changes) {
        // A slow socket skips what changed meanwhile: the next snapshot has it all.
        await ctx.connection?.writable(signal);
        // Already sent (the change that woke us was in the last snapshot, like our own arrival).
        if (rooms.version(room.id) === sent) continue;
        sent = rooms.version(room.id);
        const snapshot = rooms.snapshotFor(room.id, ctx.user.id);
        if (snapshot) yield snapshot;
      }
    } finally {
      changes.close();
      leave();
    }
  }),

  /**
   * Mini boards of the room's games, for Watch all and the minis beside your own game: the ones asked for
   * (`ids`, else the first `limit` in Watch all order). Spectator-safe and throttled; the caller must already
   * be in the room (hold `watch`).
   */
  watchBoards: authedProcedure.input(roomInput.extend(watchBoardsInputSchema.shape)).subscription(async function* ({
    ctx,
    input,
    signal,
  }): AsyncGenerator<RoomBoards> {
    const room = memberRoom(ctx.services.rooms, ctx.user.id, input.room);
    const { room: _, ...selection } = input;
    yield* ctx.services.roomBoards.watch(room.id, ctx.user.id, selection, ctx.connection, signal);
  }),

  /** Every game in the room's watch feed without boards, for Watch all's filters, search and pages. */
  watchIndex: authedProcedure.input(roomInput).subscription(async function* ({ ctx, input, signal }): AsyncGenerator<WatchIndex> {
    const room = memberRoom(ctx.services.rooms, ctx.user.id, input.room);
    yield* ctx.services.roomBoards.watchIndex(room.id, ctx.connection, signal);
  }),
});
