import { setTimeout as sleep } from 'node:timers/promises';
import {
  createTournamentSchema,
  type PairingView,
  pairingsPageSchema,
  roomRefSchema,
  type StandingRow,
  standingsPageSchema,
  type TournamentMyGame,
  type TournamentPage,
  type TournamentSummary,
  type TournamentView,
} from '@rok/shared';
import { z } from 'zod';
import { communityOf } from '../../platform/rooms';
import { memberRoom } from '../../sessions/service';
import { authedProcedure, limited, publicProcedure, router } from '../../trpc/init';
import { tournamentTopic } from './service';

const byId = z.object({ id: z.string().min(1).max(32) });

/** Shortest gap between two views to one watcher: a busy arena changes many times a second. */
export const TOURNAMENT_VIEW_INTERVAL_MS = 1_000;

export const tournamentsRouter = router({
  /** Host an arena or a round robin in the caller's room; it belongs to the room's community (`communityOf`). */
  create: authedProcedure
    .use(limited('tournamentCreate'))
    .input(createTournamentSchema)
    .mutation(({ ctx, input }) => {
      const { tournaments, rooms } = ctx.services;
      return { id: tournaments.create(ctx.user, memberRoom(rooms, ctx.user.id, input.room), input, ctx.locale) };
    }),

  /** Arena: join, or come back after withdrawing. */
  join: authedProcedure
    .use(limited('tournamentSeat'))
    .input(byId)
    .mutation(({ ctx, input }) => {
      ctx.services.tournaments.join(ctx.user, input.id);
    }),

  withdraw: authedProcedure
    .use(limited('tournamentSeat'))
    .input(byId)
    .mutation(({ ctx, input }) => {
      ctx.services.tournaments.withdraw(ctx.user, input.id);
    }),

  /** Arena: stop (or resume) getting new games. */
  pause: authedProcedure
    .use(limited('tournamentSeat'))
    .input(byId.extend({ paused: z.boolean() }))
    .mutation(({ ctx, input }) => {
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

  /** The view (top standings with your row, newest pairings, your part) on every change, at most once a second. */
  watch: authedProcedure.input(byId).subscription(async function* ({ ctx, input, signal }): AsyncGenerator<TournamentView> {
    const { tournaments, events } = ctx.services;
    tournaments.assertExists(input.id);
    // Registered before the first yield, so changes made meanwhile aren't missed.
    const changes = events.changes(tournamentTopic(input.id), signal);
    try {
      yield tournaments.view(input.id, ctx.user);
      let sentAt = Date.now();
      for await (const _ of changes) {
        const wait = sentAt + TOURNAMENT_VIEW_INTERVAL_MS - Date.now();
        if (wait > 0) await sleep(wait, undefined, { signal }).catch(() => undefined);
        if (signal?.aborted) return;
        await ctx.connection?.writable(signal);
        yield tournaments.view(input.id, ctx.user);
        sentAt = Date.now();
      }
    } finally {
      changes.close();
    }
  }),

  /** Your game in progress and your next round robin game, the moment they change: for jumping into a pairing. */
  myGame: authedProcedure.input(byId).subscription(async function* ({ ctx, input, signal }): AsyncGenerator<TournamentMyGame> {
    const { tournaments, events } = ctx.services;
    tournaments.assertExists(input.id);
    const changes = events.changes(tournamentTopic(input.id), signal);
    let sent: string | null = null;
    try {
      for (;;) {
        const mine = tournaments.myGame(input.id, ctx.user.id);
        const json = JSON.stringify(mine);
        if (json !== sent) {
          sent = json;
          yield mine;
        }
        if ((await changes.next()).done) return;
      }
    } finally {
      changes.close();
    }
  }),

  /** Standings rows in rank order, optionally only names containing `query`. */
  standings: publicProcedure
    .input(standingsPageSchema)
    .query(
      ({ ctx, input }): TournamentPage<StandingRow> =>
        ctx.services.tournaments.standingsPage(input.id, input.offset, input.limit, input.query),
    ),

  /** Pairings, newest first. */
  pairings: publicProcedure
    .input(pairingsPageSchema)
    .query(({ ctx, input }): TournamentPage<PairingView> => ctx.services.tournaments.pairingsPage(input.id, input.offset, input.limit)),

  /** The community's tournaments not over yet, then recent ones. Also in the room snapshot's 'tournaments' section. */
  listInRoom: authedProcedure
    .input(z.object({ room: roomRefSchema }))
    .query(({ ctx, input }): TournamentSummary[] =>
      ctx.services.tournaments.summaries(communityOf(memberRoom(ctx.services.rooms, ctx.user.id, input.room)), ctx.user.id),
    ),
});
