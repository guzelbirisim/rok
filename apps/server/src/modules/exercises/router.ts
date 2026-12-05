import { exercisesGameInput, exercisesNextInput } from '@rok/shared';
import { authedProcedure, router } from '../../trpc/init';

/** `learn.exercises.*`: content for the Calculation and Strategy skills. Results go through `learn.record`. */
export const exercisesRouter = router({
  /** One level's set of exercises for a skill. */
  next: authedProcedure.input(exercisesNextInput).query(({ ctx, input }) => ctx.services.exercises.next(input, ctx.locale)),
  /** A whole master game by id. */
  game: authedProcedure.input(exercisesGameInput).query(({ ctx, input }) => ctx.services.exercises.game(input.id, ctx.locale)),
});
