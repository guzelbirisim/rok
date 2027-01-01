import {
  DEFAULT_LOCALE,
  type HubView,
  type PlayerPrefs,
  type RemindersView,
  searchSchema,
  setPrefsSchema,
  setReminderSchema,
} from '@rok/shared';
import { z } from 'zod';
import { UserError } from '../../i18n';
import { HUB_TOPIC, hubTopic } from '../../platform/presence';
import type { Services } from '../../services';
import { authedProcedure, limited, router } from '../../trpc/init';

const remindersOf = ({ openArena, opponentAlerts }: Services, userId: string): RemindersView => ({
  arena: openArena.remindsMe(userId),
  opponent: opponentAlerts.isOn(userId),
});

export const hubRouter = router({
  /**
   * What follows you around Rok: your search, game and challenges, the Open Arena, and how many are online.
   * Every signed-in page holds it open, which is also what makes you online (`PresenceService`).
   */
  watch: authedProcedure.subscription(async function* ({ ctx, signal }): AsyncGenerator<HubView> {
    const { hub, events, presence } = ctx.services;
    // Registered before the first yield, so changes made meanwhile aren't missed.
    const mine = events.changes(hubTopic(ctx.user.id), signal);
    const shared = events.changes(HUB_TOPIC, signal);
    const leave = presence.enter(ctx.user.id);
    let wakeMine = mine.next();
    let wakeShared = shared.next();
    let sent: string | null = null;
    try {
      await ctx.connection?.afterHello(signal);
      while (!signal?.aborted) {
        const view = hub.view(ctx.user.id);
        const json = JSON.stringify({ ...view, serverNow: 0 });
        if (json !== sent) {
          sent = json;
          yield view;
        }
        const who = await Promise.race([wakeMine.then(() => 'mine' as const), wakeShared.then(() => 'shared' as const)]);
        if (who === 'mine') wakeMine = mine.next();
        else wakeShared = shared.next();
        await ctx.connection?.writable(signal);
      }
    } finally {
      mine.close();
      shared.close();
      leave();
    }
  }),

  /** Looks for an opponent at any of these clocks; again while searching changes them. The rest arrives in `watch`. */
  search: authedProcedure
    .use(limited('search'))
    .input(searchSchema)
    .mutation(({ ctx, input }) => {
      ctx.services.matchmaking.search(ctx.user, input.times);
    }),

  stopSearch: authedProcedure.mutation(({ ctx }) => {
    ctx.services.matchmaking.leave(ctx.user.id);
  }),

  /** Ready for the offered game. */
  ready: authedProcedure.input(z.object({ offerId: z.string().min(1).max(32) })).mutation(({ ctx, input }) => {
    ctx.services.matchmaking.ready(ctx.user.id, input.offerId);
  }),

  /** Which Discord messages you asked for: before each Open Arena, and when someone near your rating is looking. */
  reminders: authedProcedure.query(({ ctx }) => remindersOf(ctx.services, ctx.user.id)),

  /** Turns one on or off. Turning it on sends a first message; PRECONDITION_FAILED when Discord won't deliver it. */
  setReminder: authedProcedure
    .use(limited('reminder'))
    .input(setReminderSchema)
    .mutation(async ({ ctx, input: { kind, on } }) => {
      const { openArena, opponentAlerts } = ctx.services;
      const locale = ctx.locale ?? DEFAULT_LOCALE;
      if (kind === 'arena') await openArena.setReminder(ctx.user.id, on, locale);
      else await opponentAlerts.set(ctx.user.id, on, locale);
      return remindersOf(ctx.services, ctx.user.id);
    }),

  prefs: authedProcedure.query(
    ({ ctx }): PlayerPrefs => ({ ...ctx.services.users.prefs(ctx.user.id), canPickLevel: !ctx.services.ladder.isRated(ctx.user.id) }),
  ),

  setPrefs: authedProcedure.input(setPrefsSchema).mutation(({ ctx, input }) => {
    if (input.startLevel && ctx.services.ladder.isRated(ctx.user.id)) {
      throw new UserError('CONFLICT', /*i18n*/ 'You already have a rating, so your games decide it now.');
    }
    ctx.services.users.setPrefs(ctx.user.id, input);
  }),
});
