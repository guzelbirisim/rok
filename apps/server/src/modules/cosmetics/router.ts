import { BOARD_COSMETIC_IDS, PIECE_SET_IDS } from '@rok/shared';
import { z } from 'zod';
import { authedProcedure, router } from '../../trpc/init';

export const cosmeticsRouter = router({
  /** What you own (free items and achievement rewards) and what you have equipped. */
  mine: authedProcedure.query(({ ctx }) => ctx.services.cosmetics.mine(ctx.user.id)),
  /** Equips a piece set and a board; refused while either is locked. */
  equip: authedProcedure
    .input(z.object({ pieces: z.enum(PIECE_SET_IDS), board: z.enum(BOARD_COSMETIC_IDS) }))
    .mutation(({ ctx, input }) => ctx.services.cosmetics.equip(ctx.user.id, input)),
});
