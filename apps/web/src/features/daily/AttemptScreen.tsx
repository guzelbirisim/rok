import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { otherSide } from '@rok/rules';
import type { DailyAttemptView, DailyToday } from '@rok/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { type ComponentProps, type ReactNode, useEffect } from 'react';
import { Board8 } from '@/boards/Board8';
import { FlipBoardButton, useLocalFlip } from '@/boards/BoardFlip';
import { levelName } from '@/lib/engine/levels';
import { useTRPC } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { Stars } from '@/ui/kit/Stars';
import { StreakChip } from '@/ui/kit/StreakChip';
import { BoardEndMarks } from '../session/FinalMarks';
import { DailyGame } from './DailyGame';
import { attemptOutcome } from './daily';
import { materialEdgeText } from './material';
import { NextIn } from './NextIn';
import { QuestResult } from './QuestResult';

/** While a finished run's stars are being worked out on the server, look again this often. */
const GRADE_POLL_MS = 2000;

type AttemptScreenProps = Omit<ComponentProps<typeof DailyGame>, 'flip'> & {
  today: DailyToday;
  nextAt: number;
  fresh: boolean;
  children?: ReactNode;
} & Pick<ComponentProps<typeof QuestResult>, 'past' | 'practiceRunning' | 'startingPractice' | 'onPractice' | 'onBack'>;

/**
 * A finished run with its stars, accuracy and move quality: the server works them out in the seconds
 * after it ends. A few minutes at most: if the check never lands, the squares just stay grey.
 */
function useGraded(attempt: DailyAttemptView): DailyAttemptView {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { number, practice, startedAt } = attempt;
  const waiting = attempt.status !== 'playing' && attempt.quality === null;
  // An older practice run of the same day may still be in the cache.
  const gradeOf = (run: DailyAttemptView | undefined) => (run?.startedAt === startedAt && run.quality !== null ? run : null);
  const { data } = useQuery({
    ...trpc.daily.run.queryOptions({ number, practice }),
    enabled: waiting,
    staleTime: 0,
    refetchInterval: (q) => (gradeOf(q.state.data) || q.state.dataUpdateCount >= 90 ? false : GRADE_POLL_MS),
  });
  const graded = waiting ? gradeOf(data) : null;
  const landed = graded !== null && !practice;
  useEffect(() => {
    if (!landed) return;
    void queryClient.invalidateQueries({ queryKey: trpc.daily.today.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.daily.leaderboard.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.daily.history.queryKey() });
  }, [landed, queryClient, trpc]);
  return graded ?? attempt;
}

/** A run while it is played, and how it went once it's over. */
export function AttemptScreen({
  today,
  nextAt,
  fresh,
  children,
  past,
  practiceRunning,
  startingPractice,
  onPractice,
  onBack,
  ...game
}: AttemptScreenProps) {
  const compact = useIsCompact();
  const flip = useLocalFlip();
  const attempt = useGraded(game.attempt);
  const { board, streak } = game;
  if (attempt.status === 'playing') return <DailyGame {...game} flip={flip} />;
  if (compact) return <CompactSummary today={today} attempt={attempt} nextAt={nextAt} flip={flip} />;
  return (
    <div className="flex flex-col gap-3">
      {children}
      <QuestResult
        attempt={attempt}
        streak={streak}
        board={board}
        nextAt={nextAt}
        fresh={fresh}
        past={past}
        practiceRunning={practiceRunning}
        startingPractice={startingPractice}
        onPractice={onPractice}
        onBack={onBack}
      />
    </div>
  );
}

/** Picture-in-picture when no game is running: the position, today's number, how it went, and the countdown. */
export function CompactSummary({
  today,
  attempt,
  nextAt,
  flip,
}: {
  today: DailyToday;
  attempt: DailyAttemptView | null;
  nextAt: number;
  flip?: ComponentProps<typeof FlipBoardButton>;
}) {
  const { t, i18n } = useLingui();
  const status = attempt?.status ?? null;
  const number = attempt?.number ?? today.number;
  const moves = attempt?.playerMoves ?? 0;
  const name = t(levelName(today.level));
  const edge = materialEdgeText(i18n, today.fen, today.color);
  const color = attempt?.color ?? today.color;
  const orientation = flip?.flipped ? otherSide(color) : color;
  return (
    <div className="flex h-full items-center gap-3 p-2">
      <div className="h-full shrink-0">
        <Board8
          fen={attempt?.fen ?? today.fen}
          orientation={orientation}
          sounds={false}
          reserve={12}
          className="max-h-full w-auto"
          overlay={attempt && <BoardEndMarks fen={attempt.fen} orientation={orientation} outcome={attemptOutcome(attempt)} />}
        />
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
        <div className="flex items-center justify-between gap-2">
          <NextIn at={nextAt} className="text-xs" />
          {flip && <FlipBoardButton {...flip} className="size-7" />}
        </div>
      </div>
    </div>
  );
}
