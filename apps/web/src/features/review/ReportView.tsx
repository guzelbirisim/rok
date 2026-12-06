import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { otherSide } from '@rok/rules';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, PlayCircle, Target } from 'lucide-react';
import type { ReactNode } from 'react';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Illustration, InfoHint, MoveTiles, Panel, Term } from '@/ui/kit';
import { resultLine } from '../replay/gameText';
import { CLASSIFICATION } from './labels';
import { errorCounts, isKeyMoment, moveNumber, PHASES, phaseGrades, retryTargets, sideOfMove, turningPoint } from './model';
import { AccuracyRing, AnalysisMeter, BadgeLegend, ClassBadge, OriginChip, PINK_BUTTON, WithSan, WRAPPING } from './parts';
import type { ReviewSearch } from './search';
import { ANALYSIS_DEPTH } from './useGameAnalysis';
import type { ReviewModel } from './useReview';

const ERROR_CHIPS = [
  { kind: 'blunder', mark: '✕', bg: 'bg-destructive' },
  { kind: 'mistake', mark: '?', bg: 'bg-warning' },
  { kind: 'inaccuracy', mark: '·', bg: 'bg-star' },
] as const;

/** "2 blunders", "1 mistake". */
function errorCount(kind: (typeof ERROR_CHIPS)[number]['kind'], n: number): MessageDescriptor {
  switch (kind) {
    case 'blunder':
      return msg`${plural(n, { one: '# blunder', other: '# blunders' })}`;
    case 'mistake':
      return msg`${plural(n, { one: '# mistake', other: '# mistakes' })}`;
    case 'inaccuracy':
      return msg`${plural(n, { one: '# inaccuracy', other: '# inaccuracies' })}`;
  }
}

const PHASE_LABELS = {
  opening: msg({ message: 'Opening', context: 'game phase' }),
  middle: msg({ message: 'Middle', context: 'game phase' }),
  ending: msg({ message: 'Ending', context: 'game phase' }),
} as const;
const GRADE_BG = { A: 'bg-primary', B: 'bg-[#7ee08a]', C: 'bg-star', D: 'bg-warning', F: 'bg-destructive' } as const;

/** Screen 20: accuracy per side, phase grades, the tiles, the turning point and the way in to step through and retry. */
export function ReportView({ model, go }: { model: ReviewModel; go: (search: ReviewSearch) => void }) {
  const { t, i18n } = useLingui();
  const compact = useIsCompact();
  const { game, summary, reviews, mySide, names, analysis, isPlayer } = model;
  const other = otherSide(mySide);
  const done = analysis.status === 'done';
  const counts = errorCounts(reviews, mySide);
  // Retrying is practice for your own slips; people watching someone else's game just step through it.
  const retries = done && isPlayer ? retryTargets(reviews, mySide) : [];
  const worst = turningPoint(reviews, mySide);
  const turning = worst ? model.explain(worst.index) : null;
  const turningMove = worst ? moveNumber(worst.index, model.firstMover, model.firstMoveNumber) : 0;
  const myName = isPlayer ? t`You` : names[mySide];
  const opponent = names[other];
  const mine = reviews.flatMap((r, i) => (sideOfMove(i, model.firstMover) === mySide ? [r?.classification ?? null] : []));
  const moments = reviews.filter((r): r is NonNullable<typeof r> => r !== null && isKeyMoment(r.classification)).slice(0, 4);

  const errorChips = (
    <ul className="flex flex-wrap gap-2">
      {ERROR_CHIPS.map((c) => (
        <li
          key={c.kind}
          className="flex items-center gap-2 rounded-[12px] border-[3px] border-ink bg-card px-2.5 py-1.5 shadow-[0_4px_0_var(--ink)]"
        >
          <span
            className={cn('grid size-5 place-items-center rounded-[5px] border-2 border-ink text-[11px] font-black text-ink', c.bg)}
            aria-hidden
          >
            {c.mark}
          </span>
          <span className="text-sm font-black">{t(errorCount(c.kind, counts[c.kind]))}</span>
        </li>
      ))}
    </ul>
  );

  if (compact) {
    return (
      <div className="flex h-dvh items-center gap-3 p-2">
        <AccuracyRing value={summary[mySide].accuracy} color="var(--primary)" size="sm" />
        <AccuracyRing value={summary[other].accuracy} color="var(--pink)" size="sm" />
        <div className="flex min-w-0 flex-col gap-2">
          <span className="arcade-label truncate text-xs text-muted-foreground">
            <Trans>vs {opponent}</Trans>
          </span>
          <span className="flex items-center gap-2 text-sm font-black">
            {ERROR_CHIPS.map((c) => (
              <span key={c.kind} className="flex items-center gap-1">
                <span
                  className={cn('grid size-4 place-items-center rounded-[4px] border-2 border-ink text-[10px] text-ink', c.bg)}
                  aria-hidden
                >
                  {c.mark}
                </span>
                {counts[c.kind]}
                <span className="sr-only">{t(errorCount(c.kind, counts[c.kind]))}</span>
              </span>
            ))}
          </span>
          <Button size="sm" onClick={() => go({ view: 'step', ply: 0 })}>
            <PlayCircle /> <Trans>Step through</Trans>
          </Button>
        </div>
      </div>
    );
  }

  const grades = phaseGrades(reviews, mySide);
  const depth = ANALYSIS_DEPTH;
  const title = (
    <div className="flex items-center gap-3">
      <Button size="icon-sm" variant="secondary" asChild>
        <Link to="/games" aria-label={t`Your games`}>
          <ArrowLeft />
        </Link>
      </Button>
      <h1 className="arcade-title text-3xl sm:text-5xl">
        <Trans>Game report</Trans>
      </h1>
    </div>
  );
  return (
    <div className="grid gap-6 pt-2 pb-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-10 lg:pt-6">
      <section className="flex min-w-0 flex-col items-center gap-4">
        <div className="w-full lg:hidden">{title}</div>
        <div className="flex flex-wrap items-center justify-center gap-2 text-center">
          <OriginChip game={game} />
          <span className="text-sm font-bold text-muted-foreground">{resultLine(i18n, game)}</span>
        </div>
        <div className="flex items-center gap-3 sm:gap-6">
          <PlayerRing name={myName} ring={<AccuracyRing value={summary[mySide].accuracy} color="var(--primary)" />} />
          <span className="font-display text-xl text-muted-foreground">
            <Trans>VS</Trans>
          </span>
          <PlayerRing name={opponent} ring={<AccuracyRing value={summary[other].accuracy} color="var(--pink)" />} />
        </div>
        <span className="arcade-label -mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
          <Term id="accuracy">
            <Trans>Accuracy</Trans>
          </Term>
          <InfoHint title={t`Accuracy`}>
            <Trans>
              How close the moves were to the computer's best, from 0 to 100. Around 90 is excellent, 70 is a solid game. It uses Lichess's
              formula, averaged per player, at depth {depth}.
            </Trans>
          </InfoHint>
        </span>
        <div className="flex items-end gap-4">
          {PHASES.map((p) => (
            <div key={p} className="flex flex-col items-center gap-1">
              <span
                className={cn(
                  'grid size-12 place-items-center rounded-[12px] border-[3px] border-ink font-display text-2xl text-ink shadow-[0_4px_0_var(--ink)]',
                  grades[p] ? GRADE_BG[grades[p]] : 'bg-surface-2 text-muted-foreground',
                )}
              >
                {grades[p] ?? '-'}
              </span>
              <span className="arcade-label text-[11px] text-muted-foreground">{t(PHASE_LABELS[p])}</span>
            </div>
          ))}
          <InfoHint title={t`Grades`}>
            {isPlayer ? (
              <Trans>Your accuracy in each third of the game, from A (very close to the computer) down to F.</Trans>
            ) : (
              <Trans>Accuracy of {myName} in each third of the game, from A (very close to the computer) down to F.</Trans>
            )}
          </InfoHint>
        </div>
        {errorChips}
        <MoveTiles moves={mine} size="sm" legend className="w-full max-w-md items-center [&_ol]:justify-center [&_ul]:justify-center" />
        <AnalysisMeter analysis={analysis} className="w-full max-w-md" />
      </section>

      <section className="flex min-w-0 flex-col gap-4">
        <div className="hidden lg:block">{title}</div>
        {turning && worst ? (
          <Panel glow="coral" className="flex flex-col gap-1 p-4">
            <span className="arcade-label text-xs text-destructive">
              <Trans>The turning point · move {turningMove}</Trans>
            </span>
            <span className="font-display text-xl leading-tight uppercase sm:text-2xl">
              <WithSan text={turning.copy.headline} san={model.steps[worst.index]?.san ?? ''} />
            </span>
            <span className="text-sm font-semibold text-muted-foreground">{turning.copy.text}</span>
            <Button size="sm" variant="quiet" className="mt-1 self-start" onClick={() => go({ view: 'step', ply: worst.index + 1 })}>
              <Trans>Show me</Trans>
            </Button>
          </Panel>
        ) : done ? (
          <Panel className="flex items-center gap-3 p-4">
            <Illustration name="sparkles" className="size-10" />
            <span className="font-bold">
              <Trans>No mistakes at all. Clean game!</Trans>
            </span>
          </Panel>
        ) : null}
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
          <div className="flex flex-col gap-3">
            <Button size="lg" className={cn(WRAPPING, 'min-h-14')} onClick={() => go({ view: 'step', ply: worst ? worst.index + 1 : 0 })}>
              <PlayCircle /> <Trans>Step through</Trans>
            </Button>
            <span className="arcade-label text-[11px] text-accent">
              <Trans>See every move and the graph</Trans>
            </span>
          </div>
          {retries.length > 0 && (
            <div className="flex flex-col gap-3">
              <Button size="lg" variant="secondary" className={cn(WRAPPING, 'min-h-14', PINK_BUTTON)} onClick={() => go({ view: 'retry' })}>
                <Target /> {t`${plural(retries.length, { one: 'Retry # mistake', other: 'Retry # mistakes' })}`}
              </Button>
              <span className="arcade-label text-[11px] text-pink">
                <Trans>Find a better move in each</Trans>
              </span>
            </div>
          )}
        </div>
        {moments.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="arcade-label flex items-center gap-1.5 text-xs text-muted-foreground">
              <Trans>Key moments</Trans>
              <InfoHint title={t`Key moments`}>
                <Trans>The big slips and the best finds. Tap one to see it on the board.</Trans>
              </InfoHint>
            </span>
            <ul className="grid gap-x-1.5 gap-y-3 sm:grid-cols-2">
              {moments.map((r) => (
                <li key={r.index}>
                  <button
                    type="button"
                    onClick={() => go({ view: 'step', ply: r.index + 1 })}
                    className="press-3d arcade-edge flex w-full items-center gap-2 rounded-[12px] bg-card px-2 py-1.5 text-left [--press-depth:3px] [--press-edge:var(--ink)]"
                  >
                    <ClassBadge classification={r.classification} size="xs" />
                    <span className="min-w-0 truncate text-sm font-bold">{model.label(r.index)}</span>
                    <span className="ml-auto shrink-0 text-xs font-bold" style={{ color: CLASSIFICATION[r.classification].color }}>
                      {t(CLASSIFICATION[r.classification].label)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <BadgeLegend />
          <Button size="sm" variant="quiet" asChild>
            <Link to="/games/$id" params={{ id: game.id }}>
              <PlayCircle /> <Trans>Replay</Trans>
            </Link>
          </Button>
        </div>
        <EngineCredit />
      </section>
    </div>
  );
}

function PlayerRing({ name, ring }: { name: string; ring: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2">
      {ring}
      <span className="arcade-label max-w-32 truncate text-sm">{name}</span>
    </div>
  );
}
