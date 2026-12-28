import { Trans, useLingui } from '@lingui/react/macro';
import type { DailyAttemptView, DailyMoveResult } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { AttemptScreen, CompactSummary } from './AttemptScreen';
import { PastQuest } from './PastQuest';
import { QuestBefore } from './QuestBefore';
import { QuestFirstInServer } from './QuestFirstInServer';
import { useQuestBoard } from './QuestParts';
import { QuestWelcome } from './QuestWelcome';
import { clearedLine, isFirstInServer, partyCounts, partyRows } from './quest';

/** /daily: today's quest, or an older one with `?quest=N`. */
export function DailyPage({ quest }: { quest?: number }) {
  // Its own key: moving from one past quest to another starts afresh.
  return quest === undefined ? <TodaysQuest /> : <PastQuest key={quest} number={quest} />;
}

/** Today's quest before, during and after your attempt. */
function TodaysQuest() {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const compact = useIsCompact();
  const me = useSession((s) => s.user);
  const today = useQuery(trpc.daily.today.queryOptions());
  const start = useMutation(trpc.daily.start.mutationOptions());
  const practice = useMutation(trpc.daily.practice.mutationOptions());
  // The practice run on screen.
  const [practicing, setPracticing] = useState<DailyAttemptView | null>(null);
  // An attempt that just ended in this visit (celebrate it), and whether to open yesterday's unfinished one.
  const [finished, setFinished] = useState<{ attempt: DailyAttemptView; streak: number } | null>(null);
  const [resumeOld, setResumeOld] = useState(false);
  const [welcomed, setWelcomed] = useState(false);
  const board = useQuestBoard(finished?.attempt.number ?? today.data?.number);
  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.daily.today.queryKey() });
  const refreshBoards = () => {
    void queryClient.invalidateQueries({ queryKey: trpc.daily.leaderboard.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.daily.history.queryKey() });
  };

  // One absolute deadline for every countdown, and a refetch when the new quest appears.
  const nextAt = today.data ? today.dataUpdatedAt + today.data.nextInMs : null;
  useEffect(() => {
    if (nextAt === null) return;
    const id = window.setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: trpc.daily.today.queryKey() }),
      Math.max(0, nextAt - Date.now()) + 1000,
    );
    return () => clearTimeout(id);
  }, [nextAt, queryClient, trpc]);

  if (today.isPending) return compact ? <Skeleton className="m-3 h-[calc(100%-1.5rem)] rounded-3xl" /> : <QuestSkeleton />;
  if (today.isError) {
    return (
      <EmptyState
        illustration="dizzyFace"
        title={t`Couldn't load the quest`}
        description={errorMessage(today.error)}
        action={
          <Button onClick={() => void today.refetch()}>
            <RotateCcw /> <Trans>Try again</Trans>
          </Button>
        }
      />
    );
  }

  const day = today.data;
  const next = today.dataUpdatedAt + day.nextInMs;
  const onStart = () =>
    start.mutate(undefined, {
      onSuccess: () => {
        track('quest_start', {});
        void refresh();
        refreshBoards();
      },
      onError: (err) => toast.error(errorMessage(err)),
    });
  const onFinished = (a: DailyAttemptView | DailyMoveResult) => {
    setFinished({ attempt: a, streak: 'reply' in a ? a.streak : day.streak });
    setResumeOld(false);
    setPracticing(null);
    void refresh();
    if (!a.practice) refreshBoards();
  };

  const onPractice = (number: number) =>
    practice.mutate(
      { number },
      {
        onSuccess: (run) => {
          setFinished(null);
          setPracticing(run);
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    );

  // Keep the same view from the first move through the final position, including yesterday's resumed quest.
  const active = day.myAttempt?.status === 'playing' ? day.myAttempt : resumeOld ? day.unfinished : null;
  // Another tab may have played on in the practice run.
  const run = practicing && day.practice?.startedAt === practicing.startedAt ? day.practice : practicing;
  const attempt = finished?.attempt ?? run ?? active ?? day.myAttempt;
  const banner = day.unfinished && <UnfinishedBanner attempt={day.unfinished} onResume={() => setResumeOld(true)} />;
  if (attempt) {
    const isToday = attempt.number === day.number;
    // Wait for the refetch to catch up before using its move quality and final position.
    const latest = isToday && !attempt.practice && day.myAttempt && day.myAttempt.status !== 'playing' ? day.myAttempt : attempt;
    return (
      <AttemptScreen
        key={`${attempt.number}:${attempt.startedAt}`}
        today={day}
        attempt={latest}
        board={isToday || finished ? board : undefined}
        streak={finished?.streak ?? day.streak}
        nextAt={next}
        fresh={!!finished}
        onFinished={onFinished}
        onSync={() => void refresh()}
        practiceRunning={isToday && day.practice !== null && !attempt.practice}
        startingPractice={practice.isPending}
        onPractice={() => onPractice(attempt.number)}
        onBack={() => setFinished(null)}
      >
        {finished ? !isToday && <NextUpBanner number={day.number} onGo={() => setFinished(null)} /> : banner}
      </AttemptScreen>
    );
  }

  if (compact) return <CompactSummary today={day} attempt={null} nextAt={next} />;
  if (day.questsPlayed === 0 && !welcomed) {
    return (
      <QuestWelcome
        cleared={board ? clearedLine(i18n, partyRows(board, me?.id ?? null), partyCounts(board, me?.id ?? null).cleared) : null}
        onGo={() => setWelcomed(true)}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {banner}
      {isFirstInServer(board) ? (
        <QuestFirstInServer number={day.number} starting={start.isPending} onStart={onStart} />
      ) : (
        <QuestBefore today={day} board={board} nextAt={next} starting={start.isPending} onStart={onStart} />
      )}
    </div>
  );
}

function QuestSkeleton() {
  return (
    <div className="flex flex-col items-center gap-4 pt-2">
      <Skeleton className="h-16 w-72 rounded-3xl" />
      <Skeleton className="aspect-square w-full max-w-md rounded-3xl" />
      <Skeleton className="h-14 w-60 rounded-3xl" />
    </div>
  );
}

function UnfinishedBanner({ attempt, onResume }: { attempt: DailyAttemptView; onResume: () => void }) {
  const number = attempt.number;
  return (
    <Panel glow="orange" className="flex items-center gap-3 p-3 pl-4">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-display text-lg">
          <Trans>Quest #{number} is still going</Trans>
        </span>
        <span className="text-sm font-semibold text-muted-foreground">
          <Trans>It still counts for its day, whenever you finish it.</Trans>
        </span>
      </div>
      <Button onClick={onResume}>
        <Trans>Finish it</Trans> <ArrowRight />
      </Button>
    </Panel>
  );
}

function NextUpBanner({ number, onGo }: { number: number; onGo: () => void }) {
  return (
    <Panel className="flex items-center gap-3 p-3 pl-4">
      <span className="min-w-0 flex-1 font-display text-lg">
        <Trans>Quest #{number} is waiting</Trans>
      </span>
      <Button onClick={onGo}>
        <Trans>Play it</Trans> <ArrowRight />
      </Button>
    </Panel>
  );
}
