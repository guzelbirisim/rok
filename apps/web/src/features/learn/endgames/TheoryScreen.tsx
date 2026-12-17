import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { levelPassed, otherSide } from '@rok/rules';
import {
  ENDGAME_EXERCISES,
  type EndgameExerciseView,
  type EndgameSide,
  type EndgameSkillId,
  HOLD_MOVES,
  SKILLS,
  skillItemId,
} from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BookOpen, Lightbulb, RotateCcw } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { LoadError } from '@/features/games/LoadError';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/ui/dialog';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Term } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { skillHref } from '../home/links';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import { StepBar } from '../layout/StepBar';
import { DefenseCard, playHint, useBoardReserve } from './parts';
import { type EndgameGame, useEndgameGame } from './useEndgameGame';

/**
 * Endgame theory (canvas 15) for Key squares, Opposition and Rook endings: 5 exercises per level against
 * perfect defense. An exercise passes when the player reaches its theoretical result on the first try
 * with the graded side; the other side is there to practice. The level is recorded after the fifth.
 */
export function TheoryScreen({ skill, level }: { skill: EndgameSkillId; level: number }) {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<boolean[]>([]);
  const started = useRef(Date.now());
  const exercise = useQuery({ ...trpc.learn.endgames.exercise.queryOptions({ skill, level, index }), staleTime: Number.POSITIVE_INFINITY });
  const record = useMutation(
    trpc.learn.record.mutationOptions({ onSuccess: (data) => queryClient.setQueryData(trpc.learn.overview.queryKey(), data) }),
  );
  const entry = SKILLS.find((s) => s.id === skill);
  const title = entry ? i18n._(entry.title) : skill;

  function graded(passed: boolean) {
    if (results.length > index) return;
    const next = [...results, passed];
    setResults(next);
    if (next.length === ENDGAME_EXERCISES) {
      const score = next.filter(Boolean).length;
      track('endgame', { drill: skill, result: levelPassed(score, ENDGAME_EXERCISES) ? 'win' : 'loss' });
      record.mutate({
        item: skillItemId(skill, level),
        outcome: levelPassed(score, ENDGAME_EXERCISES) ? 'pass' : 'fail',
        score,
        total: ENDGAME_EXERCISES,
        ms: Date.now() - started.current,
      });
    }
  }

  if (exercise.isError)
    return <LoadError error={exercise.error} notFoundTitle={t`Exercise not found`} onRetry={() => void exercise.refetch()} />;
  if (!exercise.data) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  const done = results.length === ENDGAME_EXERCISES;
  return (
    <TheoryExercise
      key={`${level}/${index}`}
      title={title}
      exercise={exercise.data}
      passed={results[index]}
      onGraded={graded}
      summary={
        done ? (
          <LevelSummary
            score={results.filter(Boolean).length}
            nextHref={level < 5 ? skillHref(skill, level + 1) : '/learn/advanced'}
            onAgain={() => {
              setResults([]);
              setIndex(0);
              started.current = Date.now();
            }}
          />
        ) : null
      }
      onNext={index + 1 < ENDGAME_EXERCISES ? () => setIndex(index + 1) : null}
    />
  );
}

function TheoryExercise({
  title,
  exercise: ex,
  passed,
  onGraded,
  onNext,
  summary,
}: {
  title: string;
  exercise: EndgameExerciseView;
  passed: boolean | undefined;
  onGraded: (passed: boolean) => void;
  onNext: (() => void) | null;
  summary: ReactNode;
}) {
  const [side, setSide] = useState<EndgameSide>(ex.player);
  const [run, setRun] = useState(0);
  return (
    <ExerciseRun
      key={`${side}#${run}`}
      title={title}
      ex={ex}
      side={side}
      passed={passed}
      onEnd={onGraded}
      onSwitch={() => setSide(otherSide(side))}
      onRetry={() => setRun((r) => r + 1)}
      onNext={passed === undefined ? null : onNext}
      summary={summary}
    />
  );
}

function ExerciseRun({
  title,
  ex,
  side,
  passed,
  onEnd,
  onSwitch,
  onRetry,
  onNext,
  summary,
}: {
  title: string;
  ex: EndgameExerciseView;
  side: EndgameSide;
  passed: boolean | undefined;
  onEnd: (won: boolean) => void;
  onSwitch: () => void;
  onRetry: () => void;
  onNext: (() => void) | null;
  summary: ReactNode;
}) {
  const { t, i18n } = useLingui();
  const practice = side !== ex.player;
  const goal = side === 'white' ? 'promote' : 'hold';
  const game = useEndgameGame({ start: ex.fen, player: side, goal, practice, onEnd: practice ? undefined : (end) => onEnd(end.won) });
  const reserve = useBoardReserve();
  const compact = useIsCompact();
  const first = !practice && game.moves === 0 && game.status === 'play';
  const [showFirstHint, setShowFirstHint] = useState(false);
  const suggested = first && ex.arrow ? `${ex.arrow.from}${ex.arrow.to}` : null;
  const arrow = showFirstHint && suggested ? suggested : game.hint;
  const hint = game.status === 'play' ? playHint(game.fen, arrow) : null;
  const level = ex.level;
  const number = ex.index + 1;
  const total = ENDGAME_EXERCISES;
  const hold = HOLD_MOVES;
  const hintSan = hint?.san ?? '';
  const ended = game.status === 'over';
  const canSwitch = practice || ended || first;
  const coach = first && !hint;
  const guidance = (
    <div className="flex flex-col gap-2 text-sm font-bold leading-snug" aria-live="polite">
      {game.end ? (
        <p className={game.end.won ? 'text-primary' : 'text-pink'}>{i18n._(game.end.text)}</p>
      ) : (
        <>
          <div className="arcade-label flex items-center gap-2 text-sm text-primary">
            <span
              aria-hidden
              className={cn('size-4 shrink-0 rounded-full border-2 border-white', side === 'white' ? 'bg-white' : 'bg-ink')}
            />
            {game.status === 'thinking' ? (
              <Trans>Thinking…</Trans>
            ) : side === 'white' ? (
              <Trans>You're White · Your move</Trans>
            ) : (
              <Trans>You're Black · Your move</Trans>
            )}
          </div>
          {hint ? (
            <RichText text={t`Try [[${hintSan}]].`} />
          ) : side === 'white' ? (
            <Trans>Get your pawn to the last rank and keep the new piece safe.</Trans>
          ) : (
            <p>
              {practice ? (
                <Trans>Capture the pawn or stop it for {hold} moves.</Trans>
              ) : (
                <Trans>Capture the pawn or hold the draw for {hold} moves.</Trans>
              )}{' '}
              <span className="text-accent">
                {game.moves}/{hold}
              </span>
            </p>
          )}
        </>
      )}
      {game.error && <p className="text-pink">{game.error}</p>}
    </div>
  );
  return (
    <LearnBoardLayout
      fitPhone
      eyebrow={t`Advanced · level ${level} · ${number} of ${total}`}
      title={title}
      prompt={
        compact ? (
          guidance
        ) : (
          <div className="flex h-full min-h-0 flex-col gap-2 lg:gap-3">
            <StepBar steps={total} current={ex.index} />
            <Panel glow={game.status === 'play' ? 'primary' : undefined} className="p-2.5 lg:p-3">
              {guidance}
            </Panel>
            {coach && (
              <>
                <p className="text-xs font-bold text-muted-foreground">
                  <Trans>Tap a piece, then its destination.</Trans>
                </p>
                <CoachBubble className="hidden lg:flex [@media(max-height:639px)]:lg:hidden [&>div]:max-h-full" text={ex.text} />
              </>
            )}
            {ended && ex.next && !practice && <p className="text-sm font-bold text-muted-foreground">{ex.next}</p>}
          </div>
        )
      }
      board={
        <Board8
          fen={game.fen}
          orientation={side}
          movable={game.status === 'play' ? side : null}
          onMove={game.onMove}
          lastMove={game.lastMove}
          arrows={hint && arrow ? [{ startSquare: arrow.slice(0, 2), endSquare: arrow.slice(2, 4), color: 'rgb(184 255 60)' }] : []}
          marks={first && ex.marks.circles ? { circles: ex.marks.circles } : undefined}
          squareStyles={
            first && ex.marks.good
              ? Object.fromEntries(ex.marks.good.map((square) => [square, { boxShadow: 'inset 0 0 0 100vmax rgb(184 255 60 / 0.5)' }]))
              : undefined
          }
          reserve={reserve}
        />
      }
      panel={
        <>
          {ended &&
            (summary ?? (
              <div className="flex gap-2">
                <Button className="flex-1" variant="secondary" onClick={onRetry}>
                  <RotateCcw /> <Trans>Retry</Trans>
                </Button>
                {onNext && (
                  <Button className="flex-1" onClick={onNext}>
                    <Trans>Next</Trans> <ArrowRight />
                  </Button>
                )}
              </div>
            ))}
          <div className="flex gap-2 lg:flex-col">
            {game.status === 'play' && (
              <Button
                className="h-auto min-h-9 min-w-0 flex-1 whitespace-normal px-2 leading-tight"
                variant="accent"
                size="sm"
                onClick={suggested ? () => setShowFirstHint(true) : game.askHint}
                disabled={!!hint}
              >
                <Lightbulb /> {hint ? <Trans>Hint shown</Trans> : <Trans>Hint</Trans>}
              </Button>
            )}
            <ExerciseGuide title={title} ex={ex} defense={game.defense} />
          </div>
          {!ended && (
            <p className="text-xs font-bold text-muted-foreground">
              {practice ? (
                <Trans>Practice only: the other side is graded.</Trans>
              ) : passed === undefined ? (
                <Trans>Only your first try counts.</Trans>
              ) : passed ? (
                <Trans>Passed. Play it again any time.</Trans>
              ) : (
                <Trans>Missed on the first try. Retry to practice, then go on.</Trans>
              )}
            </p>
          )}
          {canSwitch && !summary && (
            <Button variant="quiet" size="sm" className="h-auto min-h-9 whitespace-normal leading-tight" onClick={onSwitch}>
              {practice ? (
                <Trans>Back to exercise</Trans>
              ) : side === 'white' ? (
                <Trans>Practice as Black</Trans>
              ) : (
                <Trans>Practice as White</Trans>
              )}
            </Button>
          )}
          {coach && <CoachBubble className="hidden [@media(max-height:639px)]:lg:flex [&>div]:max-h-full" text={ex.text} />}
          {!ended && onNext && (
            <Button size="sm" onClick={onNext}>
              <Trans>Next exercise</Trans> <ArrowRight />
            </Button>
          )}
        </>
      }
    />
  );
}

/** Keep the initial position's explanation separate from the player's current position and result. */
function ExerciseGuide({ title, ex, defense }: { title: string; ex: EndgameExerciseView; defense: EndgameGame['defense'] }) {
  const { i18n } = useLingui();
  const term = ex.skill === 'key-squares' ? 'key-square' : ex.skill === 'opposition' ? 'opposition' : null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button className="h-auto min-h-9 min-w-0 flex-1 whitespace-normal px-2 leading-tight" size="sm" variant="secondary">
          <BookOpen />
          <Trans>Starting position</Trans>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          <RichText text={ex.text} />
        </DialogDescription>
        <p className="text-sm font-bold">
          <RichText text={ex.rule} />{' '}
          {term && (
            <Term id={term}>
              <Trans>What's that word?</Trans>
            </Term>
          )}
        </p>
        <p className="text-sm font-bold">
          <Trans>Result if both play perfectly</Trans>: <span className="text-accent">{i18n._(RESULTS[ex.result])}</span>
        </p>
        {(defense || ex.skill !== 'rook-endings') && <DefenseCard defense={defense ?? 'perfect'} />}
      </DialogContent>
    </Dialog>
  );
}

function LevelSummary({ score, nextHref, onAgain }: { score: number; nextHref: string; onAgain: () => void }) {
  const passed = levelPassed(score, ENDGAME_EXERCISES);
  const total = ENDGAME_EXERCISES;
  return (
    <Panel glow={passed ? 'primary' : undefined} className="flex flex-col gap-2 p-3 text-center">
      <span className="arcade-label text-xs text-muted-foreground">
        {passed ? <Trans>Level passed</Trans> : <Trans>Level not passed yet</Trans>}
      </span>
      <span className="arcade-title text-3xl leading-none">
        <Trans>
          {score} of {total}
        </Trans>
      </span>
      <span className="text-xs font-bold text-muted-foreground">
        {passed ? <Trans>One more bar filled.</Trans> : <Trans>Pass 4 of 5 on the first try to fill the bar.</Trans>}
      </span>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onAgain}>
          <RotateCcw /> <Trans>Again</Trans>
        </Button>
        {passed && (
          <Button asChild>
            <HrefLink href={nextHref}>
              <Trans>Next</Trans> <ArrowRight />
            </HrefLink>
          </Button>
        )}
      </div>
    </Panel>
  );
}

/** The theoretical result, for display only: the code compares the English values. */
const RESULTS: Record<EndgameExerciseView['result'], MessageDescriptor> = {
  'White wins': msg`White wins`,
  'Black wins': msg`Black wins`,
  Draw: msg({ message: 'Draw', context: 'game result' }),
};
