import type { I18n } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ThreatItem } from '@rok/shared';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { StepBar } from '../layout/StepBar';
import { ExerciseGate } from './ExerciseGate';
import { ActionRow, PhoneFeedback } from './Feedback';
import { LevelResult } from './LevelResult';
import { threatProgress } from './logic';
import { type OptionState, Options } from './Options';
import { useBoardReserve } from './useBoardReserve';
import { type ExerciseLevel, useExerciseLevel } from './useExerciseLevel';

const PINK = 'rgb(255 95 150 / 0.85)';

/** Screen 14: "What does White want?" Tap every real threat; wrong picks explain why they aren't threats. */
export default function ThreatsScreen({ level }: { level: number }) {
  const ex = useExerciseLevel('threats', level);
  return (
    <ExerciseGate query={ex.query} ready={!!ex.data}>
      {() => <ThreatsRun key={ex.round} items={ex.data?.items ?? []} level={level} ex={ex} />}
    </ExerciseGate>
  );
}

function ThreatsRun({ items, level, ex }: { items: ThreatItem[]; level: number; ex: ExerciseLevel<'threats'> }) {
  const { t, i18n } = useLingui();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  // The board fits again after every pick: the answer line and the folded options change the panel's height.
  const reserve = useBoardReserve(`${index}:${picked.length}`);
  const [score, setScore] = useState(0);
  const item = items[index];
  if (!item) return null;
  const me = item.fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const progress = threatProgress(item.options, new Set(picked));
  const lastPick = picked.at(-1);
  const last = index + 1 >= items.length;

  function pick(i: number) {
    if (!item || progress.done || picked.includes(i)) return;
    const now = [...picked, i];
    setPicked(now);
    const p = threatProgress(item.options, new Set(now));
    if (!p.done) return;
    const next = score + (p.clean ? 1 : 0);
    setScore(next);
    if (last) ex.finish(next, items.length, item.id);
  }

  const states: OptionState[] = item.options.map((o, i) =>
    picked.includes(i) ? (o.threat ? 'right' : 'wrong') : progress.done ? (o.threat ? 'answer' : 'off') : 'idle',
  );
  const shownThreats = item.options.filter((o, i) => o.threat && picked.includes(i));

  const number = index + 1;
  const count = items.length;
  const san = item.last.san;
  const { found, total } = progress;
  return (
    <LearnBoardLayout
      eyebrow={t`Level ${level} · ${number} of ${count}`}
      title={me === 'white' ? t`What does Black want?` : t`What does White want?`}
      summary={t`What do they want?`}
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <StepBar steps={items.length} current={ex.outcome ? items.length : index} />
          <p className="text-sm font-bold text-muted-foreground">
            {me === 'white' ? (
              <Trans>You are White. Black just played {san}. Before you pick your move, find every threat.</Trans>
            ) : (
              <Trans>You are Black. White just played {san}. Before you pick your move, find every threat.</Trans>
            )}
            <span className="max-lg:hidden">
              {' '}
              <Trans>Strong players ask this every single move.</Trans>
            </span>
          </p>
          <div className="flex items-center gap-3">
            <Meter value={found} max={total} label={t`Threats found`} tint="sky" className="flex-1" />
            <span className="shrink-0 text-xs font-bold text-muted-foreground">
              <Trans>
                {found} of {total} found
              </Trans>
            </span>
          </div>
        </div>
      }
      board={
        <Board8
          fen={item.fen}
          orientation={me}
          lastMove={{ from: item.last.from, to: item.last.to }}
          arrows={shownThreats.map((o) => ({ startSquare: o.uci.slice(0, 2), endSquare: o.uci.slice(2, 4), color: PINK }))}
          marks={{ bad: shownThreats.map((o) => o.uci.slice(2, 4)) }}
          reserve={reserve}
          sounds={false}
        />
      }
      panel={
        ex.outcome ? (
          <LevelResult skill="threats" level={level} outcome={ex.outcome} onRetry={ex.retry} />
        ) : (
          <>
            {/* Phones fold the options away once every threat is found: the arrows show them, and Next needs the room. */}
            <Panel className={cn('flex flex-col gap-2 p-3', progress.done && 'max-lg:hidden')}>
              <span className="arcade-label text-xs text-muted-foreground">
                <Trans>Tap every threat</Trans>
              </span>
              {/* Two columns on phones so the board keeps its room. */}
              <Options
                options={item.options.map((o) => o.caption)}
                states={states}
                onPick={pick}
                columns={1}
                className="max-lg:grid-cols-2"
              />
            </Panel>
            {lastPick !== undefined && (
              <PhoneFeedback key={picked.length} short={pickLine(i18n, item.options[lastPick]?.threat ?? false, progress, picked.length)}>
                <p className="text-sm font-bold text-muted-foreground">{item.options[lastPick]?.why}</p>
              </PhoneFeedback>
            )}
            {progress.done && !last && (
              <ActionRow>
                <Button
                  size="lg"
                  onClick={() => {
                    setIndex(index + 1);
                    setPicked([]);
                  }}
                  className="h-auto min-h-14 w-full whitespace-normal py-2 text-balance"
                >
                  <Trans>Next position</Trans> <ArrowRight />
                </Button>
              </ActionRow>
            )}
          </>
        )
      }
    />
  );
}

/** The phone's one-line verdict after a pick. */
function pickLine(i18n: I18n, threat: boolean, progress: { total: number; done: boolean; clean: boolean }, picks: number): string {
  if (!progress.done) return threat ? i18n._(msg`Yes, that is a threat.`) : i18n._(msg`Not a threat.`);
  const misses = picks - progress.total;
  return progress.clean
    ? i18n._(msg`Every threat found!`)
    : i18n._(msg`Every threat found, with ${plural(misses, { one: '# miss', other: '# misses' })}.`);
}
