import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { levelPassed } from '@rok/rules';
import { ENDGAME_EXERCISES, type EndgameExerciseView, type EndgameSide, type EndgameSkillId, SKILLS, skillItemId } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Lightbulb, RotateCcw } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { LoadError } from '@/features/games/LoadError';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Term } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { skillHref } from '../home/links';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import { StepBar } from '../layout/StepBar';
import { DefenseCard, EndLine, playHint, useBoardReserve } from './parts';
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
  const { i18n } = useLingui();
  const [side, setSide] = useState<EndgameSide>(ex.player);
  const [run, setRun] = useState(0);
  const restart = (s: EndgameSide) => {
    setSide(s);
    setRun((r) => r + 1);
  };
  const ruleTerm = ex.skill === 'key-squares' ? 'key-square' : ex.skill === 'opposition' ? 'opposition' : null;

  return (
    <ExerciseRun
      key={`${side}#${run}`}
      title={title}
      ex={ex}
      side={side}
      onEnd={(won) => {
        if (side === ex.player) onGraded(won);
      }}
      prompt={(coach) => (
        <div className="flex min-h-0 flex-col gap-3">
          <StepBar steps={ENDGAME_EXERCISES} current={ex.index} />
          <CoachBubble text={ex.text}>{coach}</CoachBubble>
          <p className="text-xs font-bold text-muted-foreground">
            <RichText text={ex.rule} />
            {ruleTerm && (
              <>
                {' '}
                <Term id={ruleTerm}>
                  <Trans>What's that word?</Trans>
                </Term>
              </>
            )}
          </p>
        </div>
      )}
      panel={(game) => (
        <>
          <DefenseCard defense={game.defense ?? (ex.skill === 'rook-endings' ? null : 'perfect')} />
          <Panel className="flex flex-col gap-1 p-3">
            <span className="arcade-label text-xs text-muted-foreground">
              <Trans>Result if both play perfectly</Trans>
            </span>
            <span className={cn('arcade-title text-2xl leading-none', ex.result === 'Draw' ? 'text-accent' : 'text-primary')}>
              {i18n._(RESULTS[ex.result])}
            </span>
            {ex.next && <span className="text-xs font-bold text-muted-foreground">{ex.next}</span>}
          </Panel>
          <div className="grid grid-cols-2 gap-2">
            <Button
              size="sm"
              variant={side === 'white' ? 'accent' : 'secondary'}
              onClick={() => restart('white')}
              className="h-auto min-h-9 whitespace-normal px-2 leading-tight"
            >
              <Trans>Play as White</Trans>
            </Button>
            <Button
              size="sm"
              variant={side === 'black' ? 'accent' : 'secondary'}
              onClick={() => restart('black')}
              className="h-auto min-h-9 whitespace-normal px-2 leading-tight"
            >
              <Trans>Defend as Black</Trans>
            </Button>
          </div>
          {side !== ex.player && (
            <p className="text-xs font-bold text-muted-foreground">
              <Trans>Practice only: the other side is graded.</Trans>
            </p>
          )}
          {game.status === 'play' && (
            <Button variant="secondary" size="sm" onClick={game.askHint} disabled={!!game.hint}>
              <Lightbulb /> {game.hint ? <Trans>Hint shown</Trans> : <Trans>Hint</Trans>}
            </Button>
          )}
          {game.status === 'over' &&
            (summary ?? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => restart(side)}>
                  <RotateCcw /> <Trans>Retry</Trans>
                </Button>
                {onNext && (
                  <Button onClick={onNext}>
                    <Trans>Next</Trans> <ArrowRight />
                  </Button>
                )}
              </div>
            ))}
          {passed !== undefined && game.status !== 'over' && (
            <p className={cn('text-xs font-bold', passed ? 'text-primary' : 'text-pink')}>
              {passed ? (
                <Trans>Passed. Play it again any time.</Trans>
              ) : (
                <Trans>Missed on the first try. Retry to practice, then go on.</Trans>
              )}
            </p>
          )}
          {passed !== undefined && game.status !== 'over' && onNext && (
            <Button size="sm" onClick={onNext}>
              <Trans>Next exercise</Trans> <ArrowRight />
            </Button>
          )}
        </>
      )}
    />
  );
}

function ExerciseRun({
  title,
  ex,
  side,
  onEnd,
  prompt,
  panel,
}: {
  title: string;
  ex: EndgameExerciseView;
  side: EndgameSide;
  onEnd: (won: boolean) => void;
  prompt: (coach: ReactNode) => ReactNode;
  panel: (game: EndgameGame) => ReactNode;
}) {
  const { t } = useLingui();
  const wins = (side === 'white') === (ex.result === 'White wins');
  const goal = side === 'white' ? 'promote' : 'hold';
  const game = useEndgameGame({ start: ex.fen, player: side, goal, onEnd: (end) => onEnd(end.won) });
  const reserve = useBoardReserve();
  const hint = game.status === 'play' ? playHint(game.fen, game.hint) : null;
  const first = game.moves === 0 && game.status === 'play' && side === ex.player;
  const arrow = hint && game.hint ? game.hint : first && ex.arrow ? `${ex.arrow.from}${ex.arrow.to}` : null;

  const hintSan = hint?.san ?? '';
  const level = ex.level;
  const number = ex.index + 1;
  const total = ENDGAME_EXERCISES;
  const coach = game.end ? (
    <EndLine end={game.end} />
  ) : hint ? (
    <p className="mt-2 border-t-2 border-ink/40 pt-2">
      <RichText text={t`Try [[${hintSan}]].`} />
    </p>
  ) : !wins && game.moves === 0 ? (
    <p className="mt-2 border-t-2 border-ink/40 pt-2 text-muted-foreground">
      {ex.result === 'Draw' ? (
        <Trans>With perfect play this side can't do better than a draw. See how long you last.</Trans>
      ) : (
        <Trans>With perfect play this side loses. See how long you last.</Trans>
      )}
    </p>
  ) : null;

  return (
    <LearnBoardLayout
      eyebrow={t`Advanced · level ${level} · ${number} of ${total}`}
      title={title}
      summary={title}
      prompt={prompt(coach)}
      board={
        <Board8
          fen={game.fen}
          orientation={side}
          movable={game.status === 'play' ? side : null}
          onMove={game.onMove}
          lastMove={game.lastMove}
          arrows={arrow ? [{ startSquare: arrow.slice(0, 2), endSquare: arrow.slice(2, 4), color: 'rgb(184 255 60)' }] : []}
          marks={game.moves === 0 ? ex.marks : undefined}
          reserve={reserve}
        />
      }
      panel={
        <>
          {panel(game)}
          {game.error && <p className="text-sm font-bold text-pink">{game.error}</p>}
        </>
      }
    />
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
