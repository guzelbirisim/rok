import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { CountingItem } from '@rok/shared';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/kit/Panel';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import { StepBar } from '../layout/StepBar';
import { ExerciseGate } from './ExerciseGate';
import { ActionRow, PhoneFeedback } from './Feedback';
import { LevelResult } from './LevelResult';
import { type OptionState, Options } from './Options';
import { useBoardReserve } from './useBoardReserve';
import { type ExerciseLevel, useExerciseLevel } from './useExerciseLevel';

const LIME = 'rgb(184 255 60 / 0.85)';
const PINK = 'rgb(255 95 150 / 0.85)';
const LEVEL_NOTES: (MessageDescriptor | null)[] = [
  null,
  msg`Every attacker and defender is worth the same.`,
  msg`Pieces worth different amounts.`,
  msg`Batteries: pieces lined up behind each other.`,
  msg`Pinned pieces: counting alone can be wrong.`,
  msg`A mix of everything.`,
];

/** Screen 11: count who attacks and who defends the square, then say whether the capture is safe. */
export default function CountingScreen({ level }: { level: number }) {
  const ex = useExerciseLevel('counting', level);
  return (
    <ExerciseGate query={ex.query} ready={!!ex.data}>
      {() => <CountingRun key={ex.round} items={ex.data?.items ?? []} level={level} ex={ex} />}
    </ExerciseGate>
  );
}

function CountingRun({ items, level, ex }: { items: CountingItem[]; level: number; ex: ExerciseLevel<'counting'> }) {
  const { t, i18n } = useLingui();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  // The board fits again after the answer: the answered screen is shorter on phones, so it can grow back.
  const reserve = useBoardReserve(`${index}:${picked !== null}`);
  const [score, setScore] = useState(0);
  const item = items[index];
  if (!item) return null;
  const to = item.uci.slice(2, 4);
  const side = item.fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const last = index + 1 >= items.length;

  function pick(i: number) {
    if (picked !== null || !item) return;
    setPicked(i);
    const next = score + (item.options[i]?.correct ? 1 : 0);
    setScore(next);
    if (last) ex.finish(next, items.length, item.id);
  }

  const states: OptionState[] = item.options.map((o, i) =>
    picked === null ? 'idle' : i === picked ? (o.correct ? 'right' : 'wrong') : o.correct ? 'answer' : 'off',
  );
  const arrows =
    picked === null
      ? []
      : [
          ...item.attackers.map((sq) => ({ startSquare: sq, endSquare: to, color: LIME })),
          ...item.defenders.map((sq) => ({ startSquare: sq, endSquare: to, color: PINK })),
        ];
  const right = picked !== null && !!item.options[picked]?.correct;
  const answer = item.options.find((o) => o.correct)?.text ?? '';
  const attack = item.attackers.length;
  const defend = item.defenders.length;
  const short = right
    ? t`Right! ${plural(attack, { one: '# attacks', other: '# attack' })}, ${plural(defend, { one: '# defends', other: '# defend' })}.`
    : t`Not quite: ${answer}`;
  const note = LEVEL_NOTES[level];
  const number = index + 1;
  const count = items.length;
  const san = item.san;

  return (
    <LearnBoardLayout
      eyebrow={t`Level ${level} · ${number} of ${count}`}
      title={t`Count the captures`}
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <StepBar steps={items.length} current={ex.outcome ? items.length : index} />
          <p className="text-sm font-bold text-muted-foreground max-lg:hidden">
            <Trans>Before you take, count who attacks the square and who defends it. The board is locked: work it out first.</Trans>
          </p>
          {picked === null ? (
            <CoachBubble text={note ? i18n._(note) : ''} />
          ) : (
            <CoachBubble>
              <PhoneFeedback short={short}>
                <RichText text={item.explain} />
              </PhoneFeedback>
            </CoachBubble>
          )}
        </div>
      }
      board={<Board8 fen={item.fen} orientation={side} marks={{ circles: [to] }} arrows={arrows} reserve={reserve} sounds={false} />}
      panel={
        ex.outcome ? (
          <LevelResult skill="counting" level={level} outcome={ex.outcome} onRetry={ex.retry} />
        ) : (
          <>
            {picked !== null && (
              // Phones skip the tiles: the counts are in the short answer line and the arrows on the board.
              <div className="grid grid-cols-2 gap-2 max-lg:hidden">
                <Panel className="flex flex-col items-center p-2">
                  <span className="arcade-label text-xs text-primary">
                    <Trans>Attack</Trans>
                  </span>
                  <span className="arcade-title text-4xl text-primary">{attack}</span>
                </Panel>
                <Panel className="flex flex-col items-center p-2">
                  <span className="arcade-label text-xs text-pink">
                    <Trans>Defend</Trans>
                  </span>
                  <span className="arcade-title text-4xl text-pink">{defend}</span>
                </Panel>
              </div>
            )}
            {/* Phones fold the answered question away: the short line says how it went, and Next needs the room. */}
            <Panel className={cn('flex flex-col gap-2 p-3', picked !== null && 'max-lg:hidden')}>
              {/* normal-case and font-sans: headings are uppercase Bungee (caps-only) by default, and the capture is chess notation (Bxc5). */}
              <h2 className="font-sans text-sm font-extrabold normal-case">
                <Trans>Is {san} safe?</Trans>
              </h2>
              <Options options={item.options.map((o) => o.text)} states={states} onPick={pick} />
            </Panel>
            {picked !== null && !last && (
              <ActionRow>
                <Button
                  size="lg"
                  onClick={() => {
                    setIndex(index + 1);
                    setPicked(null);
                  }}
                  className="w-full"
                >
                  <Trans>Next</Trans> <ArrowRight />
                </Button>
              </ActionRow>
            )}
          </>
        )
      }
    />
  );
}
