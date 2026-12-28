import { Trans, useLingui } from '@lingui/react/macro';
import type { DailyAttemptView, DailyMoveResult, DailyQuestView } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Board8 } from '@/boards/Board8';
import { levelName } from '@/lib/engine/levels';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Skeleton } from '@/ui/skeleton';
import { AttemptScreen, CompactSummary } from './AttemptScreen';
import { materialEdgeText } from './material';
import { PastQuestsButton } from './PastQuestsDialog';
import { StartButton } from './QuestBefore';
import { PracticeChip, useQuestBoard } from './QuestParts';

/** An older quest: finish the run you left, look at how it went, or play it as practice. */
export function PastQuest({ number }: { number: number }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const compact = useIsCompact();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const today = useQuery(trpc.daily.today.queryOptions());
  const quest = useQuery({ ...trpc.daily.quest.queryOptions({ number }), enabled: signedIn });
  const practice = useMutation(trpc.daily.practice.mutationOptions());
  // The practice run on screen, and the run that ended in this visit.
  const [practicing, setPracticing] = useState<DailyAttemptView | null>(null);
  const [finished, setFinished] = useState<{ attempt: DailyAttemptView; streak: number } | null>(null);
  const board = useQuestBoard(quest.data?.first ? number : undefined);
  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.daily.quest.queryKey({ number }) });

  if (!signedIn) {
    return (
      <EmptyState
        illustration="calendar"
        title={t`Quest #${number}`}
        description={t`Sign in to play past quests.`}
        action={<StartButton number={number} starting={false} onStart={() => {}} />}
      />
    );
  }
  const error = quest.error ?? today.error;
  if (error) {
    return (
      <EmptyState
        illustration="dizzyFace"
        title={t`Couldn't load the quest`}
        description={errorMessage(error)}
        action={
          <Button asChild>
            <Link to="/daily">
              <RotateCcw /> <Trans>Today's quest</Trans>
            </Link>
          </Button>
        }
      />
    );
  }
  if (!quest.data || !today.data) return <Skeleton className="mx-auto mt-2 aspect-square w-full max-w-md rounded-3xl" />;

  const { first, practice: last } = quest.data;
  const nextAt = today.dataUpdatedAt + today.data.nextInMs;
  const onPractice = () =>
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
  const onFinished = (a: DailyAttemptView | DailyMoveResult) => {
    setFinished({ attempt: a, streak: 'reply' in a ? a.streak : today.data.streak });
    setPracticing(null);
    void refresh();
    if (a.practice) return;
    // An old run that counts can mend a streak.
    void queryClient.invalidateQueries({ queryKey: trpc.daily.today.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.daily.history.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.daily.leaderboard.queryKey() });
  };

  // Another tab may have played on in the practice run.
  const run = practicing && last?.startedAt === practicing.startedAt ? last : practicing;
  const attempt = finished?.attempt ?? run ?? first ?? last;
  if (attempt) {
    return (
      <AttemptScreen
        key={`${number}:${attempt.startedAt}`}
        today={today.data}
        attempt={attempt}
        board={first ? board : undefined}
        streak={finished?.streak ?? today.data.streak}
        nextAt={nextAt}
        fresh={!!finished}
        past
        onFinished={onFinished}
        onSync={() => void refresh()}
        practiceRunning={!attempt.practice && last?.status === 'playing'}
        startingPractice={practice.isPending}
        onPractice={onPractice}
        onBack={first ? () => setFinished(null) : null}
      >
        <BackToToday />
      </AttemptScreen>
    );
  }
  if (compact) return <CompactSummary today={today.data} attempt={null} nextAt={nextAt} />;
  return <PastQuestStart quest={quest.data} starting={practice.isPending} onStart={onPractice} />;
}

function BackToToday() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant="quiet" size="sm">
        <Link to="/daily">
          <ArrowLeft /> <Trans>Today's quest</Trans>
        </Link>
      </Button>
      <PastQuestsButton />
    </div>
  );
}

/** A quest you never started on its day: the position, and a start button for a practice run. */
function PastQuestStart({ quest, starting, onStart }: { quest: DailyQuestView; starting: boolean; onStart: () => void }) {
  const { t, i18n } = useLingui();
  const wide = useMediaQuery('(min-width: 768px)');
  const { number, fen, color, level } = quest;
  const name = t(levelName(level));
  const date = i18n.date(new Date(`${quest.date}T00:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3">
      <BackToToday />
      <div className="flex items-center gap-2">
        <h1 className="arcade-title text-2xl md:text-3xl">
          <Trans>Quest #{number}</Trans>
        </h1>
        <PracticeChip />
      </div>
      <p className="text-center text-sm font-semibold text-muted-foreground">
        {date} · <Trans>{name} bot</Trans> · {materialEdgeText(i18n, fen, color)}
      </p>
      <Board8 fen={fen} orientation={color} sounds={false} reserve={wide ? 340 : 400} />
      <StartButton number={number} starting={starting} onStart={onStart} label={t`Play quest #${number}`} />
    </div>
  );
}
