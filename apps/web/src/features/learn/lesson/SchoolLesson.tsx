import { bucket, COUNT_EDGES, SCHOOL, schoolItemId, type UnitId } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { useEffect } from 'react';
import { LoadError } from '@/features/games/LoadError';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { Skeleton } from '@/ui/skeleton';
import { lessonHref } from '../home/links';
import { useLearnOverview } from '../home/useLearnOverview';
import { LessonPlayer, type LessonResult } from './LessonPlayer';

const MAP_HREF = '/learn?tab=school';

/** The lesson after this one in school order, or null after the last checkpoint. */
export function nextLessonHref(unit: string, lesson: string): string | null {
  const order = SCHOOL.flatMap((u) => u.lessons.map((l) => lessonHref(u.id, l.id)));
  const at = order.indexOf(lessonHref(unit, lesson));
  return at >= 0 ? (order[at + 1] ?? null) : null;
}

/** A Chess School lesson or checkpoint: loads it, plays it with `LessonPlayer`, records the stars. */
export function SchoolLesson({ unit, lesson }: { unit: string; lesson: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const overview = useLearnOverview();
  const entryUnit = SCHOOL.find((u) => u.id === unit);
  const index = entryUnit?.lessons.findIndex((l) => l.id === lesson) ?? -1;
  const entry = entryUnit?.lessons[index];
  const content = useQuery({
    ...trpc.learn.school.lesson.queryOptions({ unit: unit as UnitId, lesson }),
    enabled: !!entry,
    // A checkpoint is a fresh draw each visit; keep it stable while playing.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  const record = useMutation(
    trpc.learn.record.mutationOptions({
      onSuccess: (data) => queryClient.setQueryData(trpc.learn.overview.queryKey(), data),
    }),
  );
  const loaded = !!entry && content.isSuccess;
  useEffect(() => {
    if (loaded) track('lesson', { id: schoolItemId(unit as UnitId, lesson), action: 'started' });
  }, [loaded, unit, lesson]);

  const back = (
    <Button asChild variant="secondary">
      <HrefLink href={MAP_HREF}>
        <ArrowLeft /> Chess school
      </HrefLink>
    </Button>
  );
  if (!entryUnit || !entry)
    return <EmptyState illustration="ghost" title="Lesson not found" description="It may have been a typo in the link." action={back} />;
  const state = overview.data?.school.units.find((u) => u.id === unit)?.lessons.find((l) => l.id === lesson)?.state;
  if (state === 'locked')
    return (
      <EmptyState
        illustration="key"
        title={`${entry.title} is locked`}
        description="Lessons open in order. Finish the ones before it first."
        action={back}
      />
    );
  if (content.isPending || overview.isPending) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  if (content.isError) return <LoadError error={content.error} notFoundTitle="Lesson not found" onRetry={() => void content.refetch()} />;

  const checkpoint = !!entry.checkpoint;
  const next = nextLessonHref(unit, lesson);

  function onFinish(result: LessonResult) {
    track('lesson', {
      id: schoolItemId(unit as UnitId, lesson),
      action: 'finished',
      stars: result.stars,
      mistakes: bucket(result.mistakes, COUNT_EDGES),
    });
    record.mutate({
      item: schoolItemId(unit as UnitId, lesson),
      outcome: result.stars > 0 ? 'pass' : 'fail',
      stars: result.stars,
      ms: Math.min(result.ms, 24 * 60 * 60_000),
    });
  }

  return (
    <LessonPlayer
      lesson={content.data}
      eyebrow={`${entryUnit.title} · ${checkpoint ? 'checkpoint' : `lesson ${index + 1}`}`}
      summary={content.data.title}
      grading={checkpoint ? 'checkpoint' : 'lesson'}
      onFinish={onFinish}
      finish={(result, restart) => (
        <Panel className="flex flex-col items-center gap-2 p-3 text-center lg:gap-3 lg:p-4">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 lg:flex-col">
            <span className="arcade-label text-xs text-muted-foreground">
              {checkpoint ? `${result.solved} of ${result.graded} solved` : 'You earned'}
            </span>
            <Stars value={result.stars} size="lg" animate />
            <span className="text-sm font-bold">
              {result.stars === 3
                ? 'Perfect!'
                : result.stars > 0
                  ? 'Replay any time to earn more stars.'
                  : 'Solve at least 4 of 6 to pass. Try again!'}
            </span>
          </div>
          {record.isError && (
            <span className="flex flex-col items-center gap-2 text-sm font-bold text-pink">
              Could not save your stars.
              <Button
                variant="warning"
                size="sm"
                onClick={() => record.variables && record.mutate(record.variables)}
                disabled={record.isPending}
              >
                <RotateCcw /> Try saving again
              </Button>
            </span>
          )}
          <div className="grid w-full grid-cols-2 gap-x-2 gap-y-4 lg:grid-cols-1">
            {result.stars > 0 && next && !record.isError && (
              <Button asChild size="lg" className="col-span-2 lg:col-span-1">
                <HrefLink href={next}>
                  Next lesson <ArrowRight />
                </HrefLink>
              </Button>
            )}
            <Button variant="secondary" onClick={checkpoint ? () => void content.refetch().then(restart) : restart}>
              <RotateCcw /> Play again
            </Button>
            <Button asChild variant="quiet">
              <HrefLink href={MAP_HREF}>Back to the map</HrefLink>
            </Button>
          </div>
        </Panel>
      )}
    />
  );
}
