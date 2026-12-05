import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { bucket, COUNT_EDGES, type DailyAttemptView, type DailyMoveResult, type DailyToday } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Board8 } from '@/boards/Board8';
import { levelName } from '@/lib/engine/levels';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { StreakChip } from '@/ui/kit/StreakChip';
import { Skeleton } from '@/ui/skeleton';
import { DailyGame } from './DailyGame';
import { materialEdgeText } from './material';
import { NextIn } from './NextIn';
import { QuestBefore } from './QuestBefore';
import { QuestFirstInServer } from './QuestFirstInServer';
import { useQuestBoard } from './QuestParts';
import { QuestResult } from './QuestResult';
import { QuestWelcome } from './QuestWelcome';
import { clearedLine, isFirstInServer, partyRows } from './quest';

/** While a finished attempt's move quality is being worked out on the server, look again this often. */
const QUALITY_POLL_MS = 3000;

/** /daily: today's quest before, during and after your attempt. */
export function DailyPage() {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const compact = useIsCompact();
  const me = useSession((s) => s.user);
  const today = useQuery({
    ...trpc.daily.today.queryOptions(),
    refetchInterval: (q) => {
      const mine = q.state.data?.myAttempt;
      // A few minutes at most: if the check never lands, the tiles just stay grey.
      const waiting = mine && mine.status !== 'playing' && mine.quality === null && q.state.dataUpdateCount < 60;
      return waiting ? QUALITY_POLL_MS : false;
    },
  });
  const start = useMutation(trpc.daily.start.mutationOptions());
  // An attempt that just ended in this visit (celebrate it), and whether to open yesterday's unfinished one.
  const [finished, setFinished] = useState<{ attempt: DailyAttemptView; streak: number } | null>(null);
  const [resumeOld, setResumeOld] = useState(false);
  const [welcomed, setWelcomed] = useState(false);
  const board = useQuestBoard(finished?.attempt.number ?? today.data?.number);
  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.daily.today.queryKey() });
  const refreshBoards = () => queryClient.invalidateQueries({ queryKey: trpc.daily.leaderboard.queryKey() });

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
        void refreshBoards();
      },
      onError: (err) => toast.error(errorMessage(err)),
    });
  const onFinished = (a: DailyAttemptView | DailyMoveResult) => {
    setFinished({ attempt: a, streak: 'reply' in a ? a.streak : day.streak });
    if (a.status !== 'playing') track('quest_end', { result: a.status, stars: a.stars, moves: bucket(a.playerMoves, COUNT_EDGES) });
    setResumeOld(false);
    void refresh();
    void refreshBoards();
  };

  // Finished just now: keep showing that result (it may be yesterday's) until the user moves on.
  if (finished) {
    const isToday = finished.attempt.number === day.number;
    // The server works out move quality a moment after the end; take it from the refetched attempt.
    const latest = isToday && day.myAttempt?.number === finished.attempt.number ? day.myAttempt : finished.attempt;
    if (compact) return <CompactSummary today={day} attempt={latest} nextAt={next} />;
    return (
      <div className="flex flex-col gap-3">
        {!isToday && <NextUpBanner number={day.number} onGo={() => setFinished(null)} />}
        <QuestResult attempt={latest} streak={finished.streak} board={board} nextAt={next} fresh />
      </div>
    );
  }

  const active = day.myAttempt?.status === 'playing' ? day.myAttempt : resumeOld ? day.unfinished : null;
  if (active) {
    return (
      <DailyGame
        key={active.number}
        attempt={active}
        board={active.number === day.number ? board : undefined}
        streak={day.streak}
        onFinished={onFinished}
        onSync={() => void refresh()}
      />
    );
  }

  if (compact) return <CompactSummary today={day} attempt={day.myAttempt} nextAt={next} />;

  const banner = day.unfinished && <UnfinishedBanner attempt={day.unfinished} onResume={() => setResumeOld(true)} />;
  if (day.myAttempt) {
    return (
      <div className="flex flex-col gap-3">
        {banner}
        <QuestResult attempt={day.myAttempt} streak={day.streak} board={board} nextAt={next} fresh={false} />
      </div>
    );
  }
  if (day.questsPlayed === 0 && !welcomed) {
    return <QuestWelcome cleared={board ? clearedLine(i18n, partyRows(board, me?.id ?? null)) : null} onGo={() => setWelcomed(true)} />;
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
          <Trans>Finish it first. It still counts for its day!</Trans>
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

/** Picture-in-picture when no game is running: the position, today's number, how it went, and the countdown. */
function CompactSummary({ today, attempt, nextAt }: { today: DailyToday; attempt: DailyAttemptView | null; nextAt: number }) {
  const { t, i18n } = useLingui();
  const status = attempt?.status ?? null;
  const number = attempt?.number ?? today.number;
  const moves = attempt?.playerMoves ?? 0;
  const name = t(levelName(today.level));
  const edge = materialEdgeText(i18n, today.fen, today.color);
  return (
    <div className="flex h-full items-center gap-3 p-2">
      <div className="h-full shrink-0">
        <Board8 fen={attempt?.fen ?? today.fen} orientation={today.color} sounds={false} reserve={12} className="max-h-full w-auto" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="arcade-label truncate text-sm text-accent">
            <Trans>Quest #{number}</Trans>
          </span>
          <StreakChip count={today.streak} className="h-7 border-2" />
        </div>
        {status === 'won' ? (
          <>
            <Stars value={attempt?.stars ?? 0} size="sm" />
            <span className="flex items-center gap-1.5 text-sm font-bold text-primary">
              <Check className="size-4" strokeWidth={3} /> <Plural value={moves} one="Cleared in # move" other="Cleared in # moves" />
            </span>
          </>
        ) : status === 'failed' ? (
          <span className="flex items-center gap-1.5 text-sm font-bold text-destructive">
            <X className="size-4" strokeWidth={3} /> <Trans>Not this time</Trans>
          </span>
        ) : (
          <span className="text-sm font-bold text-muted-foreground">
            <Trans>
              Topple the {name} bot. {edge}.
            </Trans>
          </span>
        )}
        <NextIn at={nextAt} className="text-xs" />
      </div>
    </div>
  );
}
