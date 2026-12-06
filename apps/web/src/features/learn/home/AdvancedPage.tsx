import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { type LearnOverview, SKILL_COLUMNS, type SkillColumn, type SkillProgressView } from '@rok/shared';
import { Brain, Lock, Scale, Sprout, Target } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { InfoHint, Term } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { LearnHome } from './LearnHome';
import { COLUMN_TITLES, skillHref } from './links';

const COLUMN_LOOK: Record<SkillColumn, { color: string; icon: ReactNode }> = {
  calculation: { color: 'var(--accent)', icon: <Brain /> },
  strategy: { color: 'var(--primary)', icon: <Scale /> },
  endgame: { color: 'var(--candy-orange)', icon: <Target /> },
  openings: { color: 'var(--candy-yellow)', icon: <Sprout /> },
};

/** Advanced training: four columns of skills with five level bars each (canvas screen 09). */
export function AdvancedPage() {
  const { t } = useLingui();
  return (
    <LearnHome
      tab="advanced"
      title={t`Advanced training`}
      eyebrow={t`After the chess school`}
      actions={(o) => <TrainingLevel overview={o} />}
    >
      {(o) => <SkillTree overview={o} />}
    </LearnHome>
  );
}

function TrainingLevel({ overview }: { overview: LearnOverview }) {
  return (
    <Panel className="flex items-center gap-3 px-4 py-2">
      <span className="arcade-label text-xs text-muted-foreground">
        <Term id="training-level">
          <Trans>Training level</Trans>
        </Term>
      </span>
      <span className="arcade-title text-2xl text-primary">{overview.advanced.trainingLevel}</span>
    </Panel>
  );
}

function SkillTree({ overview }: { overview: LearnOverview }) {
  const { placementPassed, skills } = overview.advanced;
  return (
    <div className="flex flex-col gap-3">
      {!placementPassed && !overview.school.finished && (
        <Panel className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
          <p className="min-w-0 flex-1 basis-60 text-sm font-bold text-muted-foreground">
            <Trans>Every skill and level is open. New to chess? The chess school is the best place to start.</Trans>
          </p>
          <Button asChild size="sm" variant="secondary" className="h-auto min-h-9 max-w-full whitespace-normal py-1.5">
            <HrefLink href="/learn/placement">
              <Trans>Know the basics? Take a quick check</Trans>
            </HrefLink>
          </Button>
        </Panel>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SKILL_COLUMNS.map((column) => (
          <SkillColumnPanel key={column} column={column} skills={skills.filter((s) => s.column === column)} />
        ))}
      </div>
      <p className="flex items-center gap-2 text-[13px] font-bold text-muted-foreground">
        <Trans>
          Each bar is a level, from easier to harder: tap a skill to play the next one, or tap any bar. Skills with a lock are coming later.
        </Trans>
        <InfoHint title={msg`Levels`}>
          <Trans>Score 7 of 10 in a level to fill its bar. You can play the levels in any order.</Trans>
        </InfoHint>
      </p>
    </div>
  );
}

function SkillColumnPanel({ column, skills }: { column: SkillColumn; skills: SkillProgressView[] }) {
  const { i18n } = useLingui();
  const look = COLUMN_LOOK[column];
  return (
    <Panel className="@container flex flex-col gap-2 p-3 [@media(max-height:639px)]:p-2.5" style={{ '--col': look.color } as CSSProperties}>
      <h2 className="flex items-center gap-2.5 pb-1">
        <span className="grid size-10 shrink-0 place-items-center rounded-[12px] border-3 border-ink bg-(--col) text-ink [&_svg]:size-5 [@media(max-height:639px)]:size-8">
          {look.icon}
        </span>
        <span className="arcade-title text-base leading-none xl:text-lg">{i18n._(COLUMN_TITLES[column])}</span>
      </h2>
      {skills.map((skill) => (
        <SkillRow key={skill.id} skill={skill} />
      ))}
    </Panel>
  );
}

function SkillRow({ skill }: { skill: SkillProgressView }) {
  const { t } = useLingui();
  const { title, levels } = skill;
  // In the four-column layout a column is too narrow for a long one-word title (Turkish "Repertuvarın") beside
  // the bars, so the bars move under the title there.
  const look =
    'flex min-h-13 items-center gap-2 rounded-xl border-3 border-ink bg-background/60 p-2 @max-[16rem]:flex-wrap @max-[16rem]:gap-y-1.5 [@media(max-height:639px)]:min-h-11 [@media(max-height:639px)]:py-1.5';
  if (skill.state === 'later')
    return (
      <div className={cn(look, 'text-muted-foreground opacity-55')}>
        <span className="arcade-label grid size-6 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface-2 text-[11px]">
          <Lock className="size-3" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 text-[13px] leading-tight font-extrabold">
          {title}
          <span className="sr-only">
            , <Trans>coming later</Trans>
          </span>
        </span>
      </div>
    );
  const next = skill.next ?? 1;
  return (
    <div className={look}>
      <HrefLink
        href={skillHref(skill.id, next)}
        aria-label={t`${title}, ${levels} of 5 levels passed`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg outline-none hover:text-accent focus-visible:ring-4 focus-visible:ring-ring/60 @max-[16rem]:basis-full"
      >
        <span className="arcade-label grid size-6 shrink-0 place-items-center rounded-lg border-2 border-ink bg-(--col) text-[11px] text-ink">
          {skill.index}
        </span>
        <span className="min-w-0 flex-1 text-[13px] leading-tight font-extrabold">{title}</span>
      </HrefLink>
      <LevelBars skill={skill.id} passed={skill.passedLevels} className="@max-[16rem]:pl-8" />
    </div>
  );
}

/**
 * Five chunky bars, passed ones in the column color. With `skill` each bar is a link to its level, so any
 * level can be started straight from the tree.
 */
export function LevelBars({ passed, skill, className }: { passed: readonly number[]; skill?: string; className?: string }) {
  const { t } = useLingui();
  return (
    <span className={cn('flex shrink-0 gap-[3px]', className)} aria-hidden={skill ? undefined : true}>
      {[1, 2, 3, 4, 5].map((level) => {
        const bar = cn('block h-3.5 w-2.5 rounded-[3px] border-2 border-ink', passed.includes(level) ? 'bg-(--col)' : 'bg-surface-2');
        if (!skill) return <span key={level} className={bar} />;
        return (
          <HrefLink
            key={level}
            href={skillHref(skill, level)}
            aria-label={t`Level ${level}`}
            // The bar is small; the padding gives it a finger-sized target.
            className="-my-2 rounded-[4px] px-px py-2 outline-none hover:brightness-125 focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <span className={bar} />
          </HrefLink>
        );
      })}
    </span>
  );
}
