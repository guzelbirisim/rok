import { Trans, useLingui } from '@lingui/react/macro';
import type { VisualizeItem } from '@rok/shared';
import { ArrowRight, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/kit/Panel';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { StepBar } from '../layout/StepBar';
import { ExerciseGate } from './ExerciseGate';
import { ActionRow, PhoneFeedback } from './Feedback';
import { LevelResult } from './LevelResult';
import { moveChips } from './logic';
import { type OptionState, Options } from './Options';
import { useBoardReserve } from './useBoardReserve';
import { type ExerciseLevel, useExerciseLevel } from './useExerciseLevel';

const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';

/** Screen 10: play the moves in your head on an empty board, then answer two questions. */
export default function VisualizeScreen({ level }: { level: number }) {
  const ex = useExerciseLevel('visualize', level);
  return (
    <ExerciseGate query={ex.query} ready={!!ex.data}>
      {() => <VisualizeRun key={ex.round} items={ex.data?.items ?? []} level={level} ex={ex} />}
    </ExerciseGate>
  );
}

function VisualizeRun({ items, level, ex }: { items: VisualizeItem[]; level: number; ex: ExerciseLevel<'visualize'> }) {
  const { t } = useLingui();
  const [index, setIndex] = useState(0);
  const [tapped, setTapped] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  // The board fits again after each answer: phones show one question at a time and fold the answered one.
  const reserve = useBoardReserve(`${index}:${tapped !== null}:${picked !== null}`);
  const [score, setScore] = useState(0);
  const item = items[index];
  const total = items.length * 2;
  if (!item) return null;
  const [tap, choose] = item.questions;
  const answered = tapped !== null && picked !== null;
  const last = index + 1 >= items.length;
  const moves = item.moves.length;

  function onTap(square: string) {
    if (tapped !== null || tap.kind !== 'tap') return;
    setTapped(square);
    if (square === tap.answer) setScore((s) => s + 1);
  }

  function onPick(i: number) {
    if (picked !== null || tapped === null || choose.kind !== 'choose') return;
    setPicked(i);
    const right = !!choose.options[i]?.correct;
    const next = score + (right ? 1 : 0);
    setScore(next);
    if (last) ex.finish(next, total, item?.id);
  }

  function next() {
    setIndex(index + 1);
    setTapped(null);
    setPicked(null);
  }

  const tapRight = tap.kind === 'tap' && tapped === tap.answer;
  const answer = tap.kind === 'tap' ? tap.answer : '';
  const states: OptionState[] =
    choose.kind === 'choose'
      ? choose.options.map((o, i) =>
          picked === null
            ? tapped === null
              ? 'off'
              : 'idle'
            : i === picked
              ? o.correct
                ? 'right'
                : 'wrong'
              : o.correct
                ? 'answer'
                : 'off',
        )
      : [];
  const question2 = choose.kind === 'choose' && (
    <>
      <span className="arcade-label text-xs text-accent">
        <Trans>Question 2 of 2</Trans>
      </span>
      <h2 className="arcade-title text-lg leading-tight">{choose.text}</h2>
      <Options options={choose.options.map((o) => o.text)} states={states} onPick={onPick} />
    </>
  );
  const rightText = choose.kind === 'choose' ? (choose.options.find((o) => o.correct)?.text ?? '') : '';

  return (
    <LearnBoardLayout
      eyebrow={t`Level ${level} · ${moves} moves`}
      title={t`Play it in your head`}
      summary={t`Visualize the board`}
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <StepBar steps={items.length} current={ex.outcome ? items.length : index} />
          <p className="text-sm font-bold text-muted-foreground max-lg:hidden">
            <Trans>The pieces are hidden. Follow the moves from the starting position, then answer the questions.</Trans>
          </p>
          <Panel className="flex flex-wrap gap-2 p-3" aria-label={t`Moves`}>
            {moveChips(item.moves).map((chip) => (
              // normal-case: arcade-label uppercases, and notation must stay as written (Nf6, not NF6).
              <span key={chip} className="arcade-label rounded-[10px] border-2 border-ink bg-surface-2 px-2.5 py-1.5 text-sm normal-case">
                {chip}
              </span>
            ))}
          </Panel>
          <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground max-lg:hidden">
            <EyeOff className="size-4 text-accent" aria-hidden />{' '}
            <Trans>
              Level {level} · {moves} moves · no board peeking
            </Trans>
          </p>
        </div>
      }
      board={
        <Board8
          fen={answered ? item.fen : EMPTY}
          coordinatesOnSquares={!answered}
          onSquareTap={onTap}
          marks={tapped && tap.kind === 'tap' ? { good: [tap.answer], bad: tapRight ? [] : [tapped] } : undefined}
          reserve={reserve}
          sounds={false}
        />
      }
      panel={
        ex.outcome ? (
          <LevelResult skill="visualize" level={level} outcome={ex.outcome} onRetry={ex.retry} />
        ) : (
          <>
            {/* Phones show one question at a time so the board can stay big. */}
            <Panel glow={tapped === null ? 'sky' : undefined} className={cn('flex flex-col gap-1 p-3', tapped !== null && 'max-lg:hidden')}>
              <span className="arcade-label text-xs text-accent">
                <Trans>Question 1 of 2</Trans>
              </span>
              <h2 className="arcade-title text-lg leading-tight">{tap.text}</h2>
              {tapped === null ? (
                <p className="text-xs font-bold text-muted-foreground">
                  <Trans>Tap the square on the board.</Trans>
                </p>
              ) : (
                <p className={tapRight ? 'text-sm font-extrabold text-primary' : 'text-sm font-extrabold text-pink'}>
                  {tapRight ? (
                    <Trans>{tapped}. Right!</Trans>
                  ) : (
                    <Trans>
                      Not {tapped}. It's on {answer}.
                    </Trans>
                  )}
                </p>
              )}
            </Panel>
            {choose.kind === 'choose' && (
              <Panel
                glow={tapped !== null && picked === null ? 'sky' : undefined}
                className={cn('flex flex-col gap-2 p-3', tapped === null && 'max-lg:hidden')}
              >
                {tap.kind === 'tap' && (
                  <p className={cn('text-xs font-extrabold lg:hidden', tapRight ? 'text-primary' : 'text-pink')}>
                    {tapRight ? <Trans>Question 1: {tapped}. Right!</Trans> : <Trans>Question 1: it was on {answer}.</Trans>}
                  </p>
                )}
                {picked === null ? (
                  question2
                ) : (
                  // Phones fold the answered question away: the short line says how it went, and Next needs the room.
                  <PhoneFeedback
                    label={<Trans>Answers</Trans>}
                    short={
                      <span className={choose.options[picked]?.correct ? 'text-primary' : 'text-pink'}>
                        {choose.options[picked]?.correct ? (
                          <Trans>Question 2: Right!</Trans>
                        ) : (
                          <Trans>Question 2: it was {rightText}.</Trans>
                        )}
                      </span>
                    }
                  >
                    {question2}
                  </PhoneFeedback>
                )}
              </Panel>
            )}
            {answered && !last && (
              <ActionRow>
                <Button size="lg" onClick={next} className="h-auto min-h-14 w-full whitespace-normal py-2 text-balance">
                  <Trans>Next moves</Trans> <ArrowRight />
                </Button>
              </ActionRow>
            )}
            {answered && (
              <p className="text-xs font-bold text-muted-foreground">
                <Trans>The board now shows the real position.</Trans>
              </p>
            )}
          </>
        )
      }
    />
  );
}
