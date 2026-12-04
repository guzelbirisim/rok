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
  return (
    <LearnHome tab="advanced" title="Advanced training" eyebrow="After the chess school" actions={(o) => <TrainingLevel overview={o} />}>
      {(o) => <SkillTree overview={o} />}
    </LearnHome>
  );
}

function TrainingLevel({ overview }: { overview: LearnOverview }) {
  return (
    <Panel className="flex items-center gap-3 px-4 py-2">
      <span className="arcade-label text-xs text-muted-foreground">
        <Term id="training-level">Training level</Term>
      </span>
      <span className="arcade-title text-2xl text-primary">{overview.advanced.trainingLevel}</span>
    </Panel>
  );
}

function SkillTree({ overview }: { overview: LearnOverview }) {
  const { open, skills } = overview.advanced;
  return (
    <div className="flex flex-col gap-3">
      {!open && (
        <Panel className="flex flex-wrap items-center gap-3 p-3">
          <Lock className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <p className="min-w-0 flex-1 basis-60 text-sm font-bold text-muted-foreground">
            Advanced training opens when you finish the chess school, or pass a quick placement check (solve 5 of 6 puzzles).
          </p>
          <Button asChild size="sm" variant="accent">
            <HrefLink href="/learn/placement">Already know the basics? Take a 6-puzzle check</HrefLink>
          </Button>
          <Button asChild size="sm" variant="secondary">
            <HrefLink href="/learn?tab=school">Go to school</HrefLink>
          </Button>
        </Panel>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SKILL_COLUMNS.map((column) => (
          <SkillColumnPanel key={column} column={column} skills={skills.filter((s) => s.column === column)} />
        ))}
      </div>
      <p className="flex items-center gap-2 text-[13px] font-bold text-muted-foreground">
        Each bar is a level. Levels unlock harder exercises, picked by how you did in your recent games. Skills with a lock are coming
        later.
        <InfoHint title="Levels">Score 7 of 10 in a level to fill its bar and open the next one.</InfoHint>
      </p>
    </div>
  );
}

function SkillColumnPanel({ column, skills }: { column: SkillColumn; skills: SkillProgressView[] }) {
  const look = COLUMN_LOOK[column];
  return (
    <Panel className="flex flex-col gap-2 p-3 [@media(max-height:639px)]:p-2.5" style={{ '--col': look.color } as CSSProperties}>
      <h2 className="flex items-center gap-2.5 pb-1">
        <span className="grid size-10 shrink-0 place-items-center rounded-[12px] border-3 border-ink bg-(--col) text-ink [&_svg]:size-5 [@media(max-height:639px)]:size-8">
          {look.icon}
        </span>
        <span className="arcade-title text-base leading-none xl:text-lg">{COLUMN_TITLES[column]}</span>
      </h2>
      {skills.map((skill) => (
        <SkillRow key={skill.id} skill={skill} />
      ))}
    </Panel>
  );
}

function SkillRow({ skill }: { skill: SkillProgressView }) {
  const open = skill.state === 'open';
  const body = (
    <>
      <span
        className={cn(
          'arcade-label grid size-6 shrink-0 place-items-center rounded-lg border-2 border-ink text-[11px]',
          open ? 'bg-(--col) text-ink' : 'bg-surface-2 text-muted-foreground',
        )}
      >
        {skill.state === 'later' ? <Lock className="size-3" aria-hidden /> : skill.index}
      </span>
      <span className="min-w-0 flex-1 text-[13px] leading-tight font-extrabold">
        {skill.title}
        {skill.state === 'later' && <span className="sr-only">, coming later</span>}
      </span>
      <LevelBars levels={skill.levels} />
    </>
  );
  const look =
    'flex min-h-13 items-center gap-2 rounded-xl border-3 border-ink bg-background/60 p-2 [@media(max-height:639px)]:min-h-11 [@media(max-height:639px)]:py-1.5';
  if (!open)
    return (
      <div className={cn(look, 'text-muted-foreground opacity-55')}>
        {body}
        {skill.state === 'locked' && <span className="sr-only">Locked</span>}
      </div>
    );
  return (
    <HrefLink
      href={skillHref(skill.id)}
      aria-label={`${skill.title}, level ${skill.levels} of 5`}
      className={cn(look, 'outline-none transition-colors hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring/60')}
    >
      {body}
    </HrefLink>
  );
}

/** Five chunky bars, filled ones in the column color. */
export function LevelBars({ levels }: { levels: number }) {
  return (
    <span className="flex shrink-0 gap-[3px]" aria-hidden>
      {Array.from({ length: 5 }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length row
          key={i}
          className={cn('h-3.5 w-2.5 rounded-[3px] border-2 border-ink', i < levels ? 'bg-(--col)' : 'bg-surface-2')}
        />
      ))}
    </span>
  );
}
