import { PLACEMENT_PASS, PLACEMENT_PUZZLES, type PuzzleOutcome } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { LoadError } from '@/features/games/LoadError';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Skeleton } from '@/ui/skeleton';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { StepBar } from '../layout/StepBar';
import { placementScore, placementVerdict } from './placement';
import { usePuzzlePlayer } from './usePuzzlePlayer';

/**
 * The placement check (decision 5): six puzzles, one per school checkpoint plus a mate in 2, graded in the
 * browser. Five clean solves open Advanced training through `learn.placement`.
 */
export function PlacementPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // One draw per attempt: no refetch in the middle of a check.
  const set = useQuery({ ...trpc.learn.puzzles.placement.queryOptions(), staleTime: Infinity, gcTime: 0, refetchOnMount: 'always' });
  const [outcomes, setOutcomes] = useState<PuzzleOutcome[]>([]);
  const [index, setIndex] = useState(0);
  const submit = useMutation({
    ...trpc.learn.placement.mutationOptions(),
    retry: 2,
    onSuccess: (res) => queryClient.setQueryData(trpc.learn.overview.queryKey(), res.overview),
  });

  const puzzles = set.data ?? [];
  const puzzle = puzzles[index] ?? null;
  const total = Math.min(PLACEMENT_PUZZLES, puzzles.length || PLACEMENT_PUZZLES);
  const player = usePuzzlePlayer(puzzle, {
    reserve: 150,
    onDone: (outcome) => {
      const next = [...outcomes, outcome];
      setOutcomes(next);
      const score = placementScore(next);
      if (next.length >= total) {
        track('placement', { solved: score.solved, passed: score.passed });
        submit.mutate({ solved: score.solved });
      }
    },
  });
  const { solved, passed } = placementScore(outcomes);
  const done = outcomes.length >= total && puzzles.length > 0;
  const finishedThis = outcomes.length > index;

  function restart() {
    setOutcomes([]);
    setIndex(0);
    submit.reset();
    void set.refetch();
  }

  if (set.isError) return <LoadError error={set.error} notFoundTitle="Placement check" onRetry={() => void set.refetch()} />;

  const dots = (
    <div className="flex gap-1.5" role="img" aria-label={`${solved} solved so far`}>
      {Array.from({ length: total }, (_, i) => {
        const o = outcomes[i];
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed row of six
            key={i}
            className={cn(
              'flex size-7 items-center justify-center rounded-[9px] border-3 border-ink text-ink [&_svg]:size-3.5',
              o === undefined ? 'bg-surface-3' : o === 'solved' ? 'bg-primary' : 'bg-pink',
            )}
          >
            {o === undefined ? null : o === 'solved' ? <Check /> : <X />}
          </span>
        );
      })}
    </div>
  );

  const result = done && (
    <div className="arcade-panel flex flex-col gap-3 p-4">
      <span className="arcade-label text-base">{passed ? 'You passed!' : 'Not yet'}</span>
      <p className="text-sm font-bold text-muted-foreground">{placementVerdict(solved, passed)}</p>
      {submit.isError && (
        <p className="text-sm font-bold text-pink">
          Couldn't save the result. {errorMessage(submit.error)}{' '}
          <Button variant="secondary" size="sm" onClick={() => submit.mutate({ solved })}>
            Try again
          </Button>
        </p>
      )}
      {passed ? (
        <Button asChild variant="primary" disabled={!submit.isSuccess}>
          <HrefLink href="/learn/advanced">
            Open Advanced training <ArrowRight />
          </HrefLink>
        </Button>
      ) : (
        <div className="flex flex-wrap gap-x-2 gap-y-3">
          <Button asChild variant="primary">
            <HrefLink href="/learn?tab=school">Go to school</HrefLink>
          </Button>
          <Button variant="secondary" onClick={restart}>
            <RotateCcw /> Try again
          </Button>
        </div>
      )}
    </div>
  );

  const next = !done && finishedThis && (
    <Button variant="accent" className="w-full" onClick={() => setIndex((i) => i + 1)}>
      Next puzzle <ArrowRight />
    </Button>
  );

  return (
    <LearnBoardLayout
      eyebrow={`Placement check · puzzle ${Math.min(index + 1, total)} of ${total}`}
      title={puzzle ? player.prompt : 'Placement check'}
      summary="Placement check"
      prompt={
        <div className="flex flex-col gap-3">
          <StepBar steps={total} current={outcomes.length} />
          <p aria-live="polite" className="text-[15px] font-bold text-muted-foreground">
            {player.state === 'solved'
              ? 'Solved!'
              : player.state === 'failed'
                ? 'Not this one. Watch the solution.'
                : `Solve ${PLACEMENT_PASS} of ${total} to open Advanced training. No hints in this one.`}
          </p>
          <div className="lg:hidden">{result || next}</div>
        </div>
      }
      board={set.isPending ? <Skeleton className="aspect-square w-full max-w-[min(100%,calc(100dvh-150px))] rounded-3xl" /> : player.board}
      panel={
        <>
          <div className="arcade-panel flex flex-col gap-2 p-4">
            <span className="arcade-label text-sm text-muted-foreground">Your answers</span>
            {dots}
            <span className="text-xs font-bold text-muted-foreground">
              One puzzle from each school unit after the first, plus a mate in 2.
            </span>
          </div>
          <div className="hidden lg:block">{result || next}</div>
        </>
      }
    />
  );
}
