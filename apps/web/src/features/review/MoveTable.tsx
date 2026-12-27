import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { type Classification, gameRating, otherSide, PHASES, type Phase, type Side } from '@rok/rules';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit';
import { CLASSIFICATION, SUMMARY_ORDER } from './labels';
import { type Grade, phaseGrades } from './model';
import { ClassBadge } from './parts';
import type { ReviewModel } from './useReview';

const PHASE_LABELS: Record<Phase, MessageDescriptor> = {
  opening: msg({ message: 'Opening', context: 'game phase' }),
  middle: msg({ message: 'Middle', context: 'game phase' }),
  ending: msg({ message: 'Ending', context: 'game phase' }),
};
const GRADE_BG = { A: 'bg-primary', B: 'bg-[#7ee08a]', C: 'bg-star', D: 'bg-warning', F: 'bg-destructive' } as const;

/** The report's numbers side by side: how many moves of each type, the game rating and a grade per phase. */
export function MoveTable({ model, names, className }: { model: ReviewModel; names: Record<Side, string>; className?: string }) {
  const { t } = useLingui();
  const { summary, reviews, phases, mySide } = model;
  const other = otherSide(mySide);
  const rating = (side: Side) => gameRating(summary[side].accuracy, reviews.filter((r) => r?.color === side).length);
  const grades = { white: phaseGrades(reviews, phases, 'white'), black: phaseGrades(reviews, phases, 'black') };
  return (
    <table className={cn('w-full table-fixed border-collapse', className)}>
      <thead className="sr-only">
        <tr>
          <th scope="col">
            <Trans>Move types</Trans>
          </th>
          <th scope="col">{names[mySide]}</th>
          <th scope="col">{names[other]}</th>
        </tr>
      </thead>
      <tbody>
        {SUMMARY_ORDER.map((c) => (
          <Row
            key={c}
            label={
              <>
                <ClassBadge classification={c} size="xs" decorative />
                {t(CLASSIFICATION[c].label)}
              </>
            }
            mine={<Count classification={c} n={summary[mySide].counts[c]} />}
            theirs={<Count classification={c} n={summary[other].counts[c]} />}
          />
        ))}
        <Row
          divided
          label={
            <>
              <Trans>Game rating</Trans>
              <InfoHint title={msg`Game rating`}>
                <Trans>
                  What rating this game was worth: its accuracy compared with 40,000 rated games on Lichess. One game says little, so expect
                  it to jump up and down.
                </Trans>
              </InfoHint>
            </>
          }
          mine={<Rating value={rating(mySide)} />}
          theirs={<Rating value={rating(other)} />}
        />
        {PHASES.map((p, i) => (
          <Row
            key={p}
            divided={i === 0}
            label={
              <>
                {t(PHASE_LABELS[p])}
                {i === 0 && (
                  <InfoHint title={msg`Grades`}>
                    <Trans>
                      How accurate the moves were in each part of the game, from A (very close to the computer) down to F. The middle starts
                      when the pieces are out, the ending when few are left.
                    </Trans>
                  </InfoHint>
                )}
              </>
            }
            mine={<GradeTile grade={grades[mySide][p]} />}
            theirs={<GradeTile grade={grades[other][p]} />}
          />
        ))}
      </tbody>
    </table>
  );
}

function Row({ label, mine, theirs, divided }: { label: ReactNode; mine: ReactNode; theirs: ReactNode; divided?: boolean }) {
  const cell = cn('py-1 text-center', divided && 'border-t-[3px] border-ink');
  return (
    <tr>
      <th scope="row" className={cn(cell, 'w-[56%] pl-1 text-left')}>
        <span className="flex items-center gap-2 text-sm font-bold">{label}</span>
      </th>
      <td className={cell}>{mine}</td>
      <td className={cell}>{theirs}</td>
    </tr>
  );
}

function Count({ classification, n }: { classification: Classification; n: number }) {
  return (
    <span
      className={cn('font-display text-base leading-none tabular-nums', n === 0 && 'text-muted-foreground opacity-60')}
      style={n > 0 ? { color: CLASSIFICATION[classification].color } : undefined}
    >
      {n}
    </span>
  );
}

function Rating({ value }: { value: number | null }) {
  return (
    <span className="inline-block min-w-14 rounded-[9px] border-[3px] border-ink bg-white px-1.5 py-0.5 text-center font-display text-base leading-tight text-ink tabular-nums">
      {value ?? '-'}
    </span>
  );
}

function GradeTile({ grade }: { grade: Grade | null }) {
  return (
    <span
      className={cn(
        'inline-grid size-7 place-items-center rounded-[8px] border-[3px] border-ink font-display text-sm leading-none text-ink',
        grade ? GRADE_BG[grade] : 'bg-surface-2 text-muted-foreground',
      )}
    >
      {grade ?? '-'}
    </span>
  );
}
