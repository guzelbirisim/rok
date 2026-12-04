import { puzzleNextInput, puzzleResultInput } from '@rok/shared';
import { authedProcedure, router } from '../../trpc/init';

/** `learn.puzzles.*`: rated puzzles, mounted in modules/learn/router.ts. */
export const puzzlesRouter = router({
  /** The next unseen puzzle near the player's level (own-game puzzles first) and their puzzle profile. */
  next: authedProcedure.input(puzzleNextInput).query(({ ctx, input }) => ctx.services.puzzles.next(ctx.user.id, input.theme)),
  /** A finished puzzle: solved, solved with a hint, or failed. Returns the new level and the change. */
  result: authedProcedure.input(puzzleResultInput).mutation(({ ctx, input }) => ctx.services.puzzles.result(ctx.user.id, input)),
  /** The six puzzles of the placement check; the result goes to `learn.placement`. */
  placement: authedProcedure.query(({ ctx }) => ctx.services.puzzles.placement()),
});
