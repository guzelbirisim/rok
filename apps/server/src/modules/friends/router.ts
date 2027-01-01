import { setTimeout as sleep } from 'node:timers/promises';
import { RATING_POOLS } from '@rok/rules';
import { type FriendsView, friendIdsSchema, friendLookupSchema, type InviteView, type RatingBoard } from '@rok/shared';
import { z } from 'zod';
import { callerKey, type DailyCapName, type Limits, tooManyToday } from '../../platform/limits';
import { HUB_TOPIC } from '../../platform/presence';
import { modeSetupSchema } from '../../sessions/router';
import { authedProcedure, limited, router } from '../../trpc/init';

const byId = z.object({ id: z.string().min(1).max(32) });
const circleSchema = z.object({ ids: friendIdsSchema });

/** How often an open friends list looks again at who started or finished a game. */
const REFRESH_MS = 5_000;

/** Keeps the friends calls about friends: nobody has enough of them to go through everyone on Rok (`DAILY_CAPS`). */
function spendToday(limits: Limits, name: DailyCapName, userId: string, items: readonly string[] | null): void {
  if (items && !limits.takeDistinct(name, callerKey(userId, undefined), items)) throw tooManyToday();
}

export const friendsRouter = router({
  /**
   * Rok players behind hashed Discord ids (`FRIEND_PREFIX_CHARS`): the page keeps the ones on the friends list.
   * This way the id of a friend who doesn't play Rok never reaches the server.
   */
  lookup: authedProcedure
    .use(limited('friendLookup'))
    .input(friendLookupSchema)
    .mutation(({ ctx, input }): string[] => {
      spendToday(ctx.services.limits, 'friendPrefixes', ctx.user.id, input.prefixes);
      return ctx.services.users.idsByPrefix(input.prefixes);
    }),

  /** The people in `ids` (Discord friends) or, for null, the ones you've played with, and what they're up to. */
  watch: authedProcedure.input(circleSchema).subscription(async function* ({ ctx, input, signal }): AsyncGenerator<FriendsView> {
    const { friends, events, limits } = ctx.services;
    spendToday(limits, 'friendIds', ctx.user.id, input.ids);
    const online = events.changes(HUB_TOPIC, signal);
    const circle = friends.circle(ctx.user.id, input.ids);
    let sent: string | null = null;
    try {
      while (!signal?.aborted) {
        const view = friends.view(ctx.user.id, circle);
        const json = JSON.stringify(view);
        if (json !== sent) {
          sent = json;
          yield view;
        }
        // Games starting and ending have no shared topic worth waking every list for: look again in a moment.
        await Promise.race([online.next(), sleep(REFRESH_MS, undefined, { signal }).catch(() => undefined)]);
        await ctx.connection?.writable(signal);
      }
    } finally {
      online.close();
    }
  }),

  /** A leaderboard of just these people and you, by Everyone rating at one speed. */
  board: authedProcedure.input(circleSchema.extend({ pool: z.enum(RATING_POOLS) })).query(({ ctx, input }): RatingBoard => {
    const { friends, ladder, limits } = ctx.services;
    spendToday(limits, 'friendIds', ctx.user.id, input.ids);
    return ladder.friendsBoard(ctx.user, friends.circle(ctx.user.id, input.ids), input.pool);
  }),

  /** Challenges someone wherever they have Rok open; they get a pop-up. */
  invite: authedProcedure
    .use(limited('invite'))
    .input(z.object({ to: z.string().min(1).max(32), setup: modeSetupSchema }))
    .mutation(({ ctx, input }): InviteView => ctx.services.friends.invite(ctx.user, input.to, input.setup)),

  accept: authedProcedure.input(byId).mutation(({ ctx, input }) => ctx.services.friends.accept(ctx.user, input.id)),

  /** Decline a challenge to you, or take back your own. */
  close: authedProcedure.input(byId).mutation(({ ctx, input }) => {
    ctx.services.friends.close(ctx.user, input.id);
  }),
});
