import type { AchievementId } from '@rok/shared';
import { authedProcedure, router } from '../../trpc/init';

export const achievementsRouter = router({
  /** Every achievement with your progress; the first look backfills what you already did. */
  list: authedProcedure.query(({ ctx }) => ctx.services.achievements.list(ctx.user.id)),
  /** Achievements as you unlock them, for the unlock toast. */
  unlocks: authedProcedure.subscription(async function* ({ ctx, signal }): AsyncGenerator<AchievementId[]> {
    const userId = ctx.user.id;
    for await (const event of ctx.services.events.stream('achievement.unlocked', signal, (e) => e.userId === userId)) yield event.ids;
  }),
});
