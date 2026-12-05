import { Trans, useLingui } from '@lingui/react/macro';
import type { GameRecord } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';
import { canReview } from '@/features/replay/modeReplay';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Skeleton } from '@/ui/skeleton';
import { ExploreView } from './ExploreView';
import { ReportView } from './ReportView';
import { RetryView } from './RetryView';
import { StepView } from './StepView';
import type { ReviewSearch } from './search';
import { useReview } from './useReview';

/** /games/$id/review: the report, step through, explore and retry views of one analyzed game. */
export function ReviewPage({ id, search }: { id: string; search: ReviewSearch }) {
  const trpc = useTRPC();
  const query = useQuery(trpc.games.get.queryOptions({ id }));
  const { t } = useLingui();
  if (query.isPending) return <ReviewSkeleton />;
  if (query.isError) {
    return (
      <EmptyState
        illustration="dizzyFace"
        title={t`Couldn't open this game`}
        description={errorMessage(query.error)}
        action={
          <Button asChild>
            <Link to="/games">
              <Trans>Your games</Trans>
            </Link>
          </Button>
        }
      />
    );
  }
  // Modes with their own replay screen (Chaos, Bughouse, 4 Player Chess) aren't plain chess the engine can read.
  if (!canReview(query.data.mode)) {
    return (
      <EmptyState
        illustration="dizzyFace"
        title={t`This game can't be reviewed`}
        description={<Trans>The computer only knows normal chess. Open the game to replay it.</Trans>}
        action={
          <Button asChild>
            <Link to="/games/$id" params={{ id }}>
              <Trans>Open the game</Trans>
            </Link>
          </Button>
        }
      />
    );
  }
  return <Review game={query.data} search={search} />;
}

function ReviewSkeleton() {
  return (
    <div className="grid gap-6 pt-6 lg:grid-cols-2">
      <div className="flex flex-col items-center gap-4">
        <Skeleton className="h-36 w-80 rounded-3xl" />
        <Skeleton className="h-12 w-60 rounded-2xl" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-14 w-72 rounded-2xl" />
        <Skeleton className="h-32 rounded-3xl" />
      </div>
    </div>
  );
}

function Review({ game, search }: { game: GameRecord; search: ReviewSearch }) {
  const model = useReview(game);
  const navigate = useNavigate();
  const go = useCallback(
    (next: ReviewSearch, replace = false) => void navigate({ to: '/games/$id/review', params: { id: game.id }, search: next, replace }),
    [navigate, game.id],
  );
  const ply = Math.min(search.ply ?? 0, model.last);

  switch (search.view) {
    case 'step':
      return <StepView model={model} ply={ply} go={go} />;
    case 'explore':
      return <ExploreView key={`${ply}:${search.line?.join(',') ?? ''}`} model={model} start={ply} line={search.line} go={go} />;
    case 'retry':
      return <RetryView model={model} only={search.move} go={go} />;
    default:
      return <ReportView model={model} go={go} />;
  }
}
