import { useLingui } from '@lingui/react/macro';
import type { LessonStep, PiecesLevel } from '@rok/shared';
import { useMemo } from 'react';
import { LessonPlayer } from '../lesson/LessonPlayer';
import { ExerciseGate } from './ExerciseGate';
import { LevelResult } from './LevelResult';
import { type ExerciseLevel, useExerciseLevel } from './useExerciseLevel';

/** Good and bad pieces: 6 positions per level in the lesson player; score = answers right the first time. */
export default function PiecesScreen({ level }: { level: number }) {
  const ex = useExerciseLevel('good-bad-pieces', level);
  return (
    <ExerciseGate query={ex.query} ready={!!ex.data}>
      {() => (ex.data ? <PiecesRun key={ex.round} pieces={ex.data.pieces} level={level} ex={ex} /> : null)}
    </ExerciseGate>
  );
}

function PiecesRun({ pieces, level, ex }: { pieces: PiecesLevel; level: number; ex: ExerciseLevel<'good-bad-pieces'> }) {
  const { t } = useLingui();
  // The level's idea first, on the first position's board.
  const lesson = useMemo(() => {
    const first = pieces.steps.find((s): s is Extract<LessonStep, { fen: string }> => 'fen' in s && !!s.fen);
    const intro: LessonStep[] = first ? [{ kind: 'explain', text: pieces.intro, fen: first.fen }] : [];
    return { title: pieces.title, steps: [...intro, ...pieces.steps] };
  }, [pieces]);
  return (
    <LessonPlayer
      lesson={lesson}
      eyebrow={t`Good and bad pieces · level ${level}`}
      onFinish={(r) => ex.finish(r.solved, r.graded, `pieces-${level}`)}
      finish={() => (ex.outcome ? <LevelResult skill="good-bad-pieces" level={level} outcome={ex.outcome} onRetry={ex.retry} /> : null)}
    />
  );
}
