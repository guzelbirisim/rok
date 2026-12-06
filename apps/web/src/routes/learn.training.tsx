import { createFileRoute } from '@tanstack/react-router';
import { TrainingPage } from '@/features/learn/coach/TrainingPage';

export const Route = createFileRoute('/learn/training')({
  component: TrainingRoute,
  validateSearch: (search: Record<string, unknown>): { level?: number; plan?: boolean } => {
    const level = Number(search.level);
    return {
      // 1 to MAX_AI_LEVEL, written out: search validation loads with the app, and @rok/rules would pull chess.js into it.
      ...(Number.isInteger(level) && level >= 1 && level <= 9 ? { level } : {}),
      ...(search.plan === true || search.plan === 'true' || search.plan === 1 ? { plan: true } : {}),
    };
  },
  staticData: { compact: true },
});

function TrainingRoute() {
  const { level, plan } = Route.useSearch();
  return <TrainingPage level={level} fromPlan={plan ?? false} />;
}
