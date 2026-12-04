import { createFileRoute } from '@tanstack/react-router';
import { AdvancedPage } from '@/features/learn/home/AdvancedPage';
import { SchoolPage } from '@/features/learn/home/SchoolPage';
import { useLearnOverview } from '@/features/learn/home/useLearnOverview';

interface LearnSearch {
  /** Forces the School tab once the player has moved on to Advanced training. */
  tab?: 'school';
}

export const Route = createFileRoute('/learn/')({
  component: LearnIndex,
  validateSearch: (search: Record<string, unknown>): LearnSearch => (search.tab === 'school' ? { tab: 'school' } : {}),
  staticData: { compact: true },
});

/** `/learn` opens the school until it's finished or skipped by the placement check, then Advanced training. */
function LearnIndex() {
  const { tab } = Route.useSearch();
  const home = useLearnOverview().data?.home ?? 'school';
  return tab === 'school' || home === 'school' ? <SchoolPage /> : <AdvancedPage />;
}
