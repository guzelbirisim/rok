import { Trans, useLingui } from '@lingui/react/macro';
import type { StructureLevel } from '@rok/shared';
import { ArrowRight, ChevronDown, Swords } from 'lucide-react';
import { useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/kit/Panel';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { LessonPlayer } from '../lesson/LessonPlayer';
import { ExerciseGate } from './ExerciseGate';
import { LevelResult } from './LevelResult';
import { PlayBothSides } from './PlayBothSides';
import { useBoardReserve } from './useBoardReserve';
import { type ExerciseLevel, useExerciseLevel } from './useExerciseLevel';

const LEGEND_TINT = { good: 'bg-primary', bad: 'bg-pink', circle: 'border-3 border-accent bg-transparent' } as const;

/**
 * Screen 13: a structure explained with marked squares and two "wants" lists, then its questions
 * (lesson player), then Play it from both sides against the bot. Score = clean answers + games held.
 */
export default function StructuresScreen({ level }: { level: number }) {
  const ex = useExerciseLevel('structures', level);
  return (
    <ExerciseGate query={ex.query} ready={!!ex.data}>
      {() => (ex.data ? <StructureRun key={ex.round} structure={ex.data.structure} level={level} ex={ex} /> : null)}
    </ExerciseGate>
  );
}

type Phase = { kind: 'intro' } | { kind: 'quiz' } | { kind: 'play'; solved: number; graded: number };

function StructureRun({ structure, level, ex }: { structure: StructureLevel; level: number; ex: ExerciseLevel<'structures'> }) {
  const { t } = useLingui();
  const [phase, setPhase] = useState<Phase>({ kind: 'intro' });

  if (phase.kind === 'quiz')
    return (
      <LessonPlayer
        lesson={structure}
        eyebrow={t`Pawn structures · level ${level}`}
        finish={(r) => (
          <Panel className="flex flex-col items-center gap-2 p-4 text-center">
            <span className="arcade-label text-xs text-muted-foreground">
              <Trans>Questions</Trans>
            </span>
            <QuizScore solved={r.solved} graded={r.graded} />
            <p className="text-sm font-bold text-muted-foreground">
              <Trans>Now play the position against the bot, once as each color.</Trans>
            </p>
            <Button
              size="lg"
              onClick={() => setPhase({ kind: 'play', solved: r.solved, graded: r.graded })}
              className="h-auto min-h-14 w-full whitespace-normal py-2 text-balance"
            >
              <Swords /> <Trans>Play both sides</Trans>
            </Button>
          </Panel>
        )}
      />
    );

  if (phase.kind === 'play' && !ex.outcome)
    return (
      <PlayBothSides
        fen={structure.play.fen}
        title={structure.title}
        wants={structure.wants}
        onDone={(held) => ex.finish(phase.solved + held, phase.graded + 2, `structure-${level}`)}
      />
    );

  return <StructureIntro structure={structure} level={level} ex={ex} onStart={() => setPhase({ kind: 'quiz' })} />;
}

/** The structure explained, then (after the level) its result. Owns its reserve: it measures this board only. */
function StructureIntro({
  structure,
  level,
  ex,
  onStart,
}: {
  structure: StructureLevel;
  level: number;
  ex: ExerciseLevel<'structures'>;
  onStart: () => void;
}) {
  const { t } = useLingui();
  const reserve = useBoardReserve();
  const questions = structure.steps.length;
  return (
    <LearnBoardLayout
      eyebrow={t`Pawn structures · level ${level}`}
      title={structure.title}
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <p className="text-sm font-bold text-muted-foreground max-lg:[@media(max-height:700px)]:hidden">{structure.intro}</p>
          {/* Short phones drop the legend under the result: the result panel needs the room. */}
          <ul className={cn('flex flex-col gap-1.5', ex.outcome && 'max-lg:[@media(max-height:700px)]:hidden')}>
            {structure.legend.map((row) => (
              <li key={row.text} className="flex items-center gap-2 text-sm font-extrabold">
                <span className={cn('size-4 shrink-0 rounded-[4px]', LEGEND_TINT[row.mark])} aria-hidden />
                {row.text}
              </li>
            ))}
          </ul>
        </div>
      }
      board={<Board8 fen={structure.fen} marks={structure.marks} reserve={reserve} sounds={false} />}
      panel={
        ex.outcome ? (
          <LevelResult skill="structures" level={level} outcome={ex.outcome} onRetry={ex.retry} />
        ) : (
          <>
            <Wants title={t`White wants`} items={structure.wants.white} tone="white" />
            <Wants title={t`Black wants`} items={structure.wants.black} tone="black" />
            <Button size="lg" onClick={onStart} className="w-full">
              <Trans>Test yourself</Trans> <ArrowRight />
            </Button>
            <p className="text-xs font-bold text-muted-foreground">
              <Trans>{questions} questions, then you play it from both sides against the bot.</Trans>
            </p>
          </>
        )
      }
    />
  );
}

/** A "wants" list. Phones fold it behind a tap (the board needs the room); wide screens always show it. */
function Wants({ title, items, tone }: { title: string; items: string[]; tone: 'white' | 'black' }) {
  const phone = useMediaQuery('(max-width: 1023px)');
  const color = tone === 'white' ? 'text-primary' : 'text-pink';
  const list = (
    <ul className="flex flex-col gap-1 text-[13px] font-bold">
      {items.map((w) => (
        <li key={w} className="flex gap-2">
          <span className={color} aria-hidden>
            •
          </span>
          {w}
        </li>
      ))}
    </ul>
  );
  return (
    <Panel glow={tone === 'white' ? 'primary' : 'pink'} className="flex flex-col gap-1.5 p-3">
      {phone ? (
        <details className="group">
          <summary className={cn('arcade-label flex cursor-pointer list-none items-center justify-between text-xs', color)}>
            {title}
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="pt-1.5">{list}</div>
        </details>
      ) : (
        <>
          <span className={cn('arcade-label text-xs', color)}>{title}</span>
          {list}
        </>
      )}
    </Panel>
  );
}

function QuizScore({ solved, graded }: { solved: number; graded: number }) {
  return (
    <span className="arcade-title text-2xl">
      <Trans>
        {solved} of {graded} right
      </Trans>
    </span>
  );
}
