import { coachPlanStepInput } from '@rok/shared';
import { authedProcedure, router } from '../../trpc/init';
import { coachTopic } from './analysis';

/** `learn.coach.*`: weak spots and the weekly plan, mounted in modules/learn/router.ts. */
export const coachRouter = router({
  /** The six bars from the latest 20 reviewed games; also queues games still waiting for a review. */
  weakSpots: authedProcedure.query(({ ctx }) => ctx.services.coach.weakSpots(ctx.user.id, ctx.locale)),
  /** This week's plan (made on the first visit of the week), with progress and the practice streak. */
  plan: authedProcedure.query(({ ctx }) => ctx.services.coach.plan(ctx.user.id, ctx.locale)),
  /** Marks a plan step done by hand (the training game). */
  planStep: authedProcedure
    .input(coachPlanStepInput)
    .mutation(({ ctx, input }) => ctx.services.coach.planStep(ctx.user.id, input.step, ctx.locale)),
  /** Ticks whenever a new review is stored for the player, so the screen refetches without a reload. */
  changes: authedProcedure.subscription(async function* ({ ctx, signal }): AsyncGenerator<number> {
    const feed = ctx.services.events.changes(coachTopic(ctx.user.id), signal);
    let n = 0;
    try {
      for await (const _ of feed) yield ++n;
    } finally {
      feed.close();
    }
  }),
});
