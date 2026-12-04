import { SKILL_COLUMNS, type SkillColumn } from '@rok/shared';
import { ArrowLeft, Lock } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useLearnSummary } from '@/app/shell/learnSummary';
import { LoadError } from '@/features/games/LoadError';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Skeleton } from '@/ui/skeleton';
import type { SkillScreens } from '../layout/skillScreens';
import { LevelBars } from './AdvancedPage';
import { COLUMN_TITLES } from './links';
import { useLearnOverview } from './useLearnOverview';

const COLUMN_COLOR: Record<SkillColumn, string> = {
  calculation: 'var(--accent)',
  strategy: 'var(--primary)',
  endgame: 'var(--candy-orange)',
  openings: 'var(--candy-yellow)',
};

/**
 * One skill: its screen from the area that owns it (`screens`), at the requested level or the next unfilled one.
 * Locked, unknown and not-yet-built skills get an empty state, so every link from the tree lands somewhere.
 */
export function SkillPage({ skillId, level, screens }: { skillId: string; level?: number; screens: SkillScreens }) {
  const overview = useLearnOverview();
  const skill = overview.data?.advanced.skills.find((s) => s.id === skillId);
  useLearnSummary(skill?.title ?? null);

  if (overview.isPending) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  if (overview.isError) return <LoadError error={overview.error} notFoundTitle="Skill not found" onRetry={() => void overview.refetch()} />;

  const back = (
    <Button asChild variant="secondary">
      <HrefLink href="/learn/advanced">
        <ArrowLeft /> Advanced training
      </HrefLink>
    </Button>
  );
  if (!skill || !SKILL_COLUMNS.includes(skill.column))
    return <EmptyState illustration="ghost" title="Skill not found" description="It may have been a typo in the link." action={back} />;
  if (skill.state !== 'open')
    return (
      <EmptyState
        illustration="key"
        title={skill.state === 'later' ? 'Coming later' : `${skill.title} is locked`}
        description={
          skill.state === 'later'
            ? 'This skill is planned but not built yet.'
            : 'Finish the chess school or pass the placement check to open Advanced training.'
        }
        action={back}
      />
    );

  // The next level to train: the one asked for if it's open, else the first unfilled one.
  const open = Math.min(skill.levels + 1, 5);
  const current = level && level >= 1 && level <= open ? level : open;
  const Screen = screens[skill.id];
  // Contract: a skill screen owns the whole page and shows the skill title and level in its LearnBoardLayout header.
  if (Screen) return <Screen level={current} />;
  return (
    <div className="flex flex-col gap-3 pt-1" style={{ '--col': COLUMN_COLOR[skill.column] } as CSSProperties}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="arcade-label text-sm text-accent">
            Learn · {COLUMN_TITLES[skill.column]} · level {current}
          </span>
          <h1 className="arcade-title text-[28px] leading-[0.95] md:text-[34px]">{skill.title}</h1>
        </div>
        <span className="flex items-center gap-2">
          <span className="arcade-label text-xs text-muted-foreground">{skill.levels} of 5 levels</span>
          <LevelBars levels={skill.levels} />
        </span>
      </div>
      <EmptyState
        illustration="books"
        title="Exercises are on the way"
        description={
          <>
            <Lock className="mr-1 inline size-4 align-[-2px]" aria-hidden />
            This skill is still being written. Check back soon.
          </>
        }
        action={back}
      />
    </div>
  );
}
