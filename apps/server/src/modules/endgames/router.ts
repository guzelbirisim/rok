import { endgameDrillInput, endgameExerciseInput, endgameReplyInput } from '@rok/shared';
import { authedProcedure, router } from '../../trpc/init';

/** `learn.endgames.*`, mounted under `learn` in modules/learn/router.ts. Results go through `learn.record`. */
export const endgamesRouter = router({
  /** A fresh start position for one of the four drills. */
  drill: authedProcedure.input(endgameDrillInput).query(({ ctx, input }) => ctx.services.endgames.drill(input.id, ctx.locale)),
  /** One theory exercise (Key squares, Opposition, Rook endings). */
  exercise: authedProcedure
    .input(endgameExerciseInput)
    .query(({ ctx, input }) => ctx.services.endgames.exercise(input.skill, input.level, input.index, ctx.locale)),
  /** The bot's reply or a hint: our tables, the tablebase, or the engine ("Strong defense"). */
  reply: authedProcedure.input(endgameReplyInput).mutation(({ ctx, input }) => ctx.services.endgames.reply(ctx.user.id, input)),
});
