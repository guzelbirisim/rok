import { authedProcedure, router } from '../../trpc/init';

export const ratingRouter = router({
  /** Your own estimated rating. Private for now: there is no way to ask for someone else's. */
  estimate: authedProcedure.query(({ ctx }) => ctx.services.rating.estimate(ctx.user.id)),
});
