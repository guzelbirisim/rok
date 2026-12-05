import { learnPlacementInput, learnRecordInput } from '@rok/shared';
import { authedProcedure, router } from '../../trpc/init';
import { coachRouter } from '../coach/router';
import { endgamesRouter } from '../endgames/router';
import { exercisesRouter } from '../exercises/router';
import { openingsRouter, repertoireRouter } from '../openings/router';
import { puzzlesRouter } from '../puzzles/router';
import { schoolRouter } from '../school/router';

/** Every `learn.*` procedure: the skeleton's progress calls plus one sub-router per Learn module. */
export const learnRouter = router({
  /** Everything the map, the skill tree and the practice list need, in one call. */
  overview: authedProcedure.query(({ ctx }) => ctx.services.learn.overview(ctx.user.id, ctx.locale)),
  /** Stores a browser-graded result and returns the updated overview. */
  record: authedProcedure.input(learnRecordInput).mutation(({ ctx, input }) => ctx.services.learn.record(ctx.user.id, input, ctx.locale)),
  /** The placement check: 5 of 6 opens Advanced training. */
  placement: authedProcedure
    .input(learnPlacementInput)
    .mutation(({ ctx, input }) => ctx.services.learn.placement(ctx.user.id, input.solved, ctx.locale)),
  school: schoolRouter,
  puzzles: puzzlesRouter,
  coach: coachRouter,
  openings: openingsRouter,
  repertoire: repertoireRouter,
  endgames: endgamesRouter,
  exercises: exercisesRouter,
});
