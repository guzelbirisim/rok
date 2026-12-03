import type { DailyAttemptView, DailyToday } from '@chessdc/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, RotateCcw, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Illustration } from '@/ui/kit/Illustration';
import { Skeleton } from '@/ui/skeleton';
import { DailyGame } from './DailyGame';
import { DailyIntro } from './DailyIntro';
import { DailyResult } from './DailyResult';
import { NextIn } from './NextIn';

/** /daily: today's challenge before, during and after your attempt. */
export function DailyPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const compact = useIsCompact();
  const today = useQuery(trpc.daily.today.queryOptions());
  const start = useMutation(trpc.daily.start.mutationOptions());
  // An attempt that just ended in this visit (celebrate it), and whether to open yesterday's unfinished one.
  const [finished, setFinished] = useState<DailyAttemptView | null>(null);
  const [resumeOld, setResumeOld] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.daily.today.queryKey() });

  // One absolute deadline for every countdown, and a refetch when the new challenge appears.
  const nextAt = today.data ? today.dataUpdatedAt + today.data.nextInMs : null;
  useEffect(() => {
    if (nextAt === null) return;
    const id = window.setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: trpc.daily.today.queryKey() }),
      Math.max(0, nextAt - Date.now()) + 1000,
    );
    return () => clearTimeout(id);
  }, [nextAt, queryClient, trpc]);

  if (today.isPending) return compact ? <Skeleton className="m-3 h-[calc(100%-1.5rem)] rounded-3xl" /> : <DailySkeleton />;
  if (today.isError) {
    return (
      <EmptyState
        illustration="dizzyFace"
        title="Couldn't load the daily"
        description={errorMessage(today.error)}
        action={
          <Button onClick={() => void today.refetch()}>
            <RotateCcw /> Try again
          </Button>
        }
      />
    );
  }

  const t = today.data;
  const next = today.dataUpdatedAt + t.nextInMs;
  const onFinished = (a: DailyAttemptView) => {
    setFinished(a);
    setResumeOld(false);
    void refresh();
  };

  // Finished just now: keep showing that result (it may be yesterday's) until the user moves on.
  if (finished) {
    const isToday = finished.number === t.number;
    return (
      <div className="flex flex-col gap-4 pt-2">
        {!isToday && <NextUpBanner number={t.number} onGo={() => setFinished(null)} />}
        {compact ? (
          <DailyCompactSummary today={t} attempt={finished} nextAt={next} />
        ) : (
          <DailyResult attempt={finished} streak={t.streak} nextAt={next} fresh />
        )}
      </div>
    );
  }

  const active = t.myAttempt?.status === 'playing' ? t.myAttempt : resumeOld ? t.unfinished : null;
  if (active) return <DailyGame key={active.number} attempt={active} onFinished={onFinished} onSync={() => void refresh()} />;

  if (compact) return <DailyCompactSummary today={t} attempt={t.myAttempt} nextAt={next} />;

  return (
    <div className="flex flex-col gap-4 pt-2">
      {t.unfinished && <UnfinishedBanner attempt={t.unfinished} onResume={() => setResumeOld(true)} />}
      {t.myAttempt ? (
        <DailyResult attempt={t.myAttempt} streak={t.streak} nextAt={next} fresh={false} />
      ) : (
        <DailyIntro
          today={t}
          nextAt={next}
          starting={start.isPending}
          onStart={() =>
            start.mutate(undefined, {
              onSuccess: () => void refresh(),
              onError: (err) => toast.error(errorMessage(err)),
            })
          }
        />
      )}
    </div>
  );
}

function DailySkeleton() {
  return (
    <div className="grid gap-5 pt-2 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-44 rounded-3xl" />
        <Skeleton className="h-28 rounded-3xl" />
        <Skeleton className="h-40 rounded-3xl" />
      </div>
      <Skeleton className="aspect-square rounded-3xl" />
    </div>
  );
}

function UnfinishedBanner({ attempt, onResume }: { attempt: DailyAttemptView; onResume: () => void }) {
  return (
    <motion.div initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      <Card className="flex-row items-center gap-3 border-mode-daily/50 bg-[color-mix(in_oklab,var(--mode-daily)_14%,var(--card))] p-3 pl-4">
        <Illustration name="hourglass" className="size-10 animate-wiggle" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-display text-lg font-semibold">Daily #{attempt.number} is still going</span>
          <span className="text-sm text-muted-foreground">Finish it first. It still counts for its day!</span>
        </div>
        <Button onClick={onResume}>
          Finish it <ArrowRight />
        </Button>
      </Card>
    </motion.div>
  );
}

function NextUpBanner({ number, onGo }: { number: number; onGo: () => void }) {
  return (
    <Card className="flex-row items-center gap-3 p-3 pl-4">
      <Illustration name="calendar" className="size-10" />
      <span className="min-w-0 flex-1 font-display text-lg font-semibold">Daily #{number} is waiting</span>
      <Button onClick={onGo}>
        Play it <ArrowRight />
      </Button>
    </Card>
  );
}

/** Picture-in-picture when no game is running: today's number, how it went, and the countdown. */
function DailyCompactSummary({ today, attempt, nextAt }: { today: DailyToday; attempt: DailyAttemptView | null; nextAt: number }) {
  const status = attempt?.status ?? null;
  return (
    <div className="flex h-full items-center gap-4 p-4">
      <Illustration name="calendar" className="size-16 shrink-0" float />
      <div className="flex min-w-0 flex-col gap-1">
        <span className="font-display text-2xl leading-none font-semibold">Daily #{attempt?.number ?? today.number}</span>
        {status === 'won' ? (
          <span className="flex items-center gap-1.5 font-semibold text-candy-green">
            <Check className="size-5" strokeWidth={3} /> Won in {attempt?.playerMoves} moves
          </span>
        ) : status === 'failed' ? (
          <span className="flex items-center gap-1.5 font-semibold text-candy-coral">
            <X className="size-5" strokeWidth={3} /> Not this time
          </span>
        ) : (
          <span className="font-semibold text-muted-foreground">
            {today.materialEdge} vs {today.levelName}
          </span>
        )}
        <NextIn at={nextAt} className="font-normal" />
      </div>
    </div>
  );
}
