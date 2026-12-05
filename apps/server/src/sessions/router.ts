import { type ModeCommand, type ModeSetup, roomRefSchema, type SessionView } from '@rok/shared';
import { z } from 'zod';
import { authedProcedure, publicProcedure, router } from '../trpc/init';
import { memberRoom, sessionTopic } from './service';

/** Typed for clients from the shared mode maps; the server validates with the mode's own schemas. */
export const modeSetupSchema = z.custom<ModeSetup>(
  (v) => typeof v === 'object' && v !== null && 'mode' in v && typeof v.mode === 'string' && 'config' in v,
  'Pick a game mode',
);
const modeCommandSchema = z.custom<ModeCommand>((v) => typeof v === 'object' && v !== null, "That move isn't valid");

const sessionId = z.string().min(1).max(32);
const byId = z.object({ id: sessionId });

export const sessionsRouter = router({
  /** Open a table in the caller's room and sit down (in `seatId`, or the first seat). */
  create: authedProcedure
    .input(z.object({ room: roomRefSchema, setup: modeSetupSchema, seatId: z.string().min(1).max(32).optional() }))
    .mutation(({ ctx, input }) => {
      const { sessions, rooms } = ctx.services;
      const room = memberRoom(rooms, ctx.user.id, input.room);
      return { id: sessions.createTable(ctx.user, room, input.setup.mode, input.setup.config, input.seatId) };
    }),

  sit: authedProcedure.input(z.object({ id: sessionId, seatId: z.string().min(1).max(32) })).mutation(({ ctx, input }) => {
    ctx.services.sessions.sit(ctx.user, input.id, input.seatId);
  }),

  stand: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.sessions.stand(ctx.user, input.id);
  }),

  ready: authedProcedure.input(z.object({ id: sessionId, ready: z.boolean() })).mutation(({ ctx, input }) => {
    ctx.services.sessions.setReady(ctx.user, input.id, input.ready);
  }),

  /** Host only: start once enough players sit and all are ready. */
  start: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.sessions.start(ctx.user, input.id);
  }),

  /** A mode command. `rev` is the session revision the client saw. Returns the caller's new view. */
  command: authedProcedure
    .input(z.object({ id: sessionId, rev: z.number().int().min(0), command: modeCommandSchema }))
    .mutation(({ ctx, input }): SessionView => ctx.services.sessions.command(ctx.user, input.id, input.rev, input.command, ctx.locale)),

  /** A clock ran out and the game is paused: the winning side keeps playing (`keep`) or takes the win. */
  decideFlag: authedProcedure.input(z.object({ id: sessionId, keep: z.boolean() })).mutation(({ ctx, input }) => {
    ctx.services.sessions.decideFlag(ctx.user, input.id, input.keep);
  }),

  /** "+30 s" on the opponent's clock. */
  giveTime: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.sessions.giveTime(ctx.user, input.id);
  }),

  /** Ask for a rematch; once every player asked, `nextSessionId` is set for everyone. */
  rematch: authedProcedure.input(byId).mutation(({ ctx, input }) => ctx.services.sessions.rematch(ctx.user, input.id)),

  /** Stand up, forfeit a running game, or decline a rematch afterwards. */
  leave: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.sessions.leave(ctx.user, input.id);
  }),

  get: publicProcedure.input(byId).query(({ ctx, input }): SessionView => ctx.services.sessions.view(input.id, ctx.user, ctx.locale)),

  /**
   * Follow a session. Full views on every change. Players count as connected while this is open;
   * one who closes it for two minutes while an opponent waits forfeits.
   */
  watch: authedProcedure.input(byId).subscription(async function* ({ ctx, input, signal }): AsyncGenerator<SessionView> {
    const { sessions, events } = ctx.services;
    sessions.assertExists(input.id);
    // Registered before the first yield, so changes made meanwhile aren't missed.
    const changes = events.changes(sessionTopic(input.id), signal);
    const disconnect = sessions.connect(input.id, ctx.user.id);
    try {
      yield sessions.view(input.id, ctx.user, ctx.locale);
      for await (const _ of changes) yield sessions.view(input.id, ctx.user, ctx.locale);
    } finally {
      changes.close();
      disconnect();
    }
  }),
});
