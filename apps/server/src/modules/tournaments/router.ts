import { createTournamentSchema, roomRefSchema, type TournamentSummary, type TournamentView } from '@rok/shared';
import { z } from 'zod';
import { communityOf } from '../../platform/rooms';
import { memberRoom } from '../../sessions/service';
import { authedProcedure, publicProcedure, router } from '../../trpc/init';
import { tournamentTopic } from './service';

const byId = z.object({ id: z.string().min(1).max(32) });

export const tournamentsRouter = router({
  /** Host an arena or a round robin in the caller's room; it belongs to the room's community (`communityOf`). */
  create: authedProcedure.input(createTournamentSchema).mutation(({ ctx, input }) => {
    const { tournaments, rooms } = ctx.services;
    return { id: tournaments.create(ctx.user, memberRoom(rooms, ctx.user.id, input.room), input, ctx.locale) };
  }),

  /** Arena: join, or come back after withdrawing. */
  join: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.tournaments.join(ctx.user, input.id);
  }),

  withdraw: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.tournaments.withdraw(ctx.user, input.id);
  }),

  /** Arena: stop (or resume) getting new games. */
  pause: authedProcedure.input(byId.extend({ paused: z.boolean() })).mutation(({ ctx, input }) => {
    ctx.services.tournaments.pause(ctx.user, input.id, input.paused);
  }),

  /** Host only. */
  start: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.tournaments.start(ctx.user, input.id);
  }),

  /** Round robin host: settle unfinished games and start the next round. */
  forceNextRound: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.tournaments.forceNextRound(ctx.user, input.id);
  }),

  get: publicProcedure.input(byId).query(({ ctx, input }): TournamentView => ctx.services.tournaments.view(input.id, ctx.user)),

  /** Full views (standings, pairings, your game) on every change. */
  watch: authedProcedure.input(byId).subscription(async function* ({ ctx, input, signal }): AsyncGenerator<TournamentView> {
    const { tournaments, events } = ctx.services;
    tournaments.assertExists(input.id);
    // Registered before the first yield, so changes made meanwhile aren't missed.
    const changes = events.changes(tournamentTopic(input.id), signal);
    try {
      yield tournaments.view(input.id, ctx.user);
      for await (const _ of changes) yield tournaments.view(input.id, ctx.user);
    } finally {
      changes.close();
    }
  }),

  /** The community's tournaments not over yet, then recent ones. Also in the room snapshot's 'tournaments' section. */
  listInRoom: authedProcedure
    .input(z.object({ room: roomRefSchema }))
    .query(({ ctx, input }): TournamentSummary[] =>
      ctx.services.tournaments.summaries(communityOf(memberRoom(ctx.services.rooms, ctx.user.id, input.room))),
    ),
});
