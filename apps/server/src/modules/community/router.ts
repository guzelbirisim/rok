import type { CommunityMembership } from '@rok/shared';
import { authedProcedure, limited, router } from '../../trpc/init';

export const communityRouter = router({
  /** Whether you're in the official Rok Discord server, so the invite card stays away once you are. */
  membership: authedProcedure
    .use(limited('communityMembership'))
    .query(({ ctx }): Promise<CommunityMembership> => ctx.services.community.membership(ctx.user.id)),
});
