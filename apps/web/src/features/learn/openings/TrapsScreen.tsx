import { Trans, useLingui } from '@lingui/react/macro';
import { levelPassed } from '@rok/rules';
import { type LibraryPuzzle, levelStars, skillItemId } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, Lightbulb } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Term } from '@/ui/kit/InfoHint';
import { Skeleton } from '@/ui/skeleton';
import { LevelResult } from '../exercises/LevelResult';
import type { LevelOutcome } from '../exercises/useExerciseLevel';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { StepBar } from '../layout/StepBar';
import { LessonPlayer } from '../lesson/LessonPlayer';
import { usePuzzlePlayer } from '../puzzles/usePuzzlePlayer';

const BOARD_RESERVE = 150;

/**
 * "Opening traps", one level: two named traps in the lesson player, then library puzzles themed `opening`
 * (no rating change). Score = clean answers out of the level's graded answers; 70% passes.
 */
export default function TrapsScreen({ level }: { level: number }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [round, setRound] = useState(0);
  const navigate = useNavigate();
  // Pin the level in the URL, so passing it doesn't swap this screen to the next level under the result.
  useEffect(() => {
    void navigate({ to: '.', search: { level }, replace: true });
  }, [navigate, level]);
  const set = useQuery({ ...trpc.learn.openings.traps.queryOptions({ level }), staleTime: Number.POSITIVE_INFINITY, gcTime: 0 });
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [outcome, setOutcome] = useState<LevelOutcome | null>(null);
  const started = useRef(Date.now());
  const record = useMutation(
    trpc.learn.record.mutationOptions({
      onSuccess: (data) => queryClient.setQueryData(trpc.learn.overview.queryKey(), data),
    }),
  );

  if (set.isPending || set.isFetching) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  if (set.isError) return <LoadError error={set.error} notFoundTitle={t`Level not found`} onRetry={() => void set.refetch()} />;
  const { traps, puzzles, total } = set.data;
  const items = traps.length + puzzles.length;
  const current = Math.min(index + 1, items);
  const eyebrow = t`Opening traps · level ${level} · ${current} of ${items}`;

  function advance(gained: number) {
    const nextScore = score + gained;
    setScore(nextScore);
    if (index + 1 < items) {
      setIndex(index + 1);
      return;
    }
    const passed = levelPassed(nextScore, total);
    const stars = levelStars(nextScore, total);
    setOutcome({ score: nextScore, total, stars, passed });
    record.mutate({
      item: skillItemId('traps', level),
      outcome: passed ? 'pass' : 'fail',
      score: nextScore,
      total,
      stars: passed ? stars : undefined,
      ms: Math.min(Date.now() - started.current, 24 * 60 * 60_000),
    });
  }

  function retry() {
    setIndex(0);
    setScore(0);
    setOutcome(null);
    started.current = Date.now();
    setRound((r) => r + 1);
    void set.refetch();
  }

  if (outcome)
    return (
      <LearnBoardLayout
        eyebrow={t`Opening traps · level ${level}`}
        title={t`Opening traps`}
        prompt={<CoachBubble text={t`Traps work because people play fast in the opening. Now you know these, you won't fall for them.`} />}
        board={<LevelResult skill="traps" level={level} outcome={outcome} onRetry={retry} />}
      />
    );

  const trap = traps[index];
  const trapTitle = trap?.title;
  if (trap)
    return (
      <LessonPlayer
        key={`${round}-${trap.id}`}
        lesson={trap}
        eyebrow={eyebrow}
        summary={t`Opening traps: ${trapTitle}`}
        finish={(result) => (
          <Button size="lg" onClick={() => advance(result.solved)}>
            <Trans>Next</Trans> <ArrowRight />
          </Button>
        )}
      />
    );
  const puzzle = puzzles[index - traps.length];
  if (!puzzle) return null;
  return <TrapPuzzle key={`${round}-${puzzle.id}`} puzzle={puzzle} eyebrow={eyebrow} steps={items} index={index} onNext={advance} />;
}

function TrapPuzzle({
  puzzle,
  eyebrow,
  steps,
  index,
  onNext,
}: {
  puzzle: LibraryPuzzle;
  eyebrow: string;
  steps: number;
  index: number;
  onNext: (gained: number) => void;
}) {
  const { t } = useLingui();
  const player = usePuzzlePlayer(puzzle, { reserve: BOARD_RESERVE });
  const puzzlePrompt = player.prompt;
  const over = player.outcome !== null;
  const text =
    player.outcome === 'solved'
      ? t`Solved! That is how opening mistakes get punished.`
      : player.outcome === 'hint'
        ? t`Solved with a hint. It counts once you find it alone.`
        : player.outcome === 'failed'
          ? t`Not this time. Watch the solution, then carry on.`
          : t`${puzzlePrompt} This position comes from a real game's opening.`;
  return (
    <LearnBoardLayout
      eyebrow={eyebrow}
      title={t`Opening puzzle`}
      summary={t`Opening traps: a puzzle`}
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <StepBar steps={steps} current={index} />
          <CoachBubble text={text} />
        </div>
      }
      board={player.board}
      panel={
        <>
          <p className="text-[13px] font-bold text-muted-foreground">
            <Trans>
              Library puzzles from Lichess games that went wrong early. They don't change your puzzle level. Spot the{' '}
              <Term id="hanging-piece">loose piece</Term> or the mate.
            </Trans>
          </p>
          {over ? (
            <Button size="lg" onClick={() => onNext(player.outcome === 'solved' ? 1 : 0)}>
              <Trans>Next</Trans> <ArrowRight />
            </Button>
          ) : (
            <Button variant="secondary" onClick={player.hint} disabled={player.hinted || player.state !== 'solving'}>
              <Lightbulb /> <Trans>Hint</Trans>
            </Button>
          )}
        </>
      }
    />
  );
}
