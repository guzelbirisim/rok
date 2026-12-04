import { type ComponentType, lazy, Suspense } from 'react';
import { Skeleton } from '@/ui/skeleton';
import type { SkillScreen, SkillScreens } from '../layout/skillScreens';

/** A screen whose code loads on first use, with a skeleton meanwhile. */
function onDemand(load: () => Promise<{ default: ComponentType<{ level: number }> }>): SkillScreen {
  const Screen = lazy(load);
  return ({ level }) => (
    <Suspense fallback={<Skeleton className="mt-2 h-80 rounded-3xl" />}>
      <Screen level={level} />
    </Suspense>
  );
}

/** This area's skill screens, by skill id. The skill route (`/learn/skills/$skill`) reads it. */
export const skillScreens: SkillScreens = {
  visualize: onDemand(() => import('./VisualizeScreen')),
  counting: onDemand(() => import('./CountingScreen')),
  guess: onDemand(() => import('./GuessScreen')),
  structures: onDemand(() => import('./StructuresScreen')),
  'good-bad-pieces': onDemand(() => import('./PiecesScreen')),
  threats: onDemand(() => import('./ThreatsScreen')),
};
