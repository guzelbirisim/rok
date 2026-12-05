import { UNIT_IDS } from '@rok/shared';
import { z } from 'zod';
import { authedProcedure, router } from '../../trpc/init';

/** `learn.school.*`, mounted under `learn` in modules/learn/router.ts. */
export const schoolRouter = router({
  /** One lesson's steps, or a freshly picked checkpoint. Results go through `learn.record`. */
  lesson: authedProcedure
    .input(z.object({ unit: z.enum(UNIT_IDS), lesson: z.string().min(1).max(40) }))
    .query(({ ctx, input }) => ctx.services.school.lesson(input.unit, input.lesson, ctx.locale)),
});
