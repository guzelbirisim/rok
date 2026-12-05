import { Trans, useLingui } from '@lingui/react/macro';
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
  const { t, i18n } = useLingui();
  const overview = useLearnOverview();
  const skill = overview.data?.advanced.skills.find((s) => s.id === skillId);
  useLearnSummary(skill?.title ?? null);

  if (overview.isPending) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  if (overview.isError)
    return <LoadError error={overview.error} notFoundTitle={t`Skill not found`} onRetry={() => void overview.refetch()} />;

  const back = (
    <Button asChild variant="secondary">
      <HrefLink href="/learn/advanced">
        <ArrowLeft /> <Trans>Advanced training</Trans>
      </HrefLink>
    </Button>
  );
  if (!skill || !SKILL_COLUMNS.includes(skill.column))
    return (
      <EmptyState illustration="ghost" title={t`Skill not found`} description={t`It may have been a typo in the link.`} action={back} />
    );
  const title = skill.title;
  if (skill.state === 'later')
    return (
      <EmptyState illustration="key" title={t`Coming later`} description={t`This skill is planned but not built yet.`} action={back} />
    );

  // Any level can be played: the one asked for, else the recommended one (the lowest not passed yet).
  const current = level ?? skill.next ?? 1;
  const Screen = screens[skill.id];
  // Contract: a skill screen owns the whole page and shows the skill title and level in its LearnBoardLayout header.
  if (Screen) return <Screen level={current} />;
  const column = i18n._(COLUMN_TITLES[skill.column]);
  const levels = skill.levels;
  return (
    <div className="flex flex-col gap-3 pt-1" style={{ '--col': COLUMN_COLOR[skill.column] } as CSSProperties}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="arcade-label text-sm text-accent">
            <Trans>
              Learn · {column} · level {current}
            </Trans>
          </span>
          <h1 className="arcade-title text-[28px] leading-[0.95] md:text-[34px]">{title}</h1>
        </div>
        <span className="flex items-center gap-2">
          <span className="arcade-label text-xs text-muted-foreground">
            <Trans>{levels} of 5 levels passed</Trans>
          </span>
          <LevelBars passed={skill.passedLevels} skill={skill.id} />
        </span>
      </div>
      <EmptyState
        illustration="books"
        title={t`Exercises are on the way`}
        description={
          <>
            <Lock className="mr-1 inline size-4 align-[-2px]" aria-hidden />
            <Trans>This skill is still being written. Check back soon.</Trans>
          </>
        }
        action={back}
      />
    </div>
  );
}
