import { createFileRoute } from '@tanstack/react-router';
import { DailyPage } from '@/features/daily/DailyPage';

export const Route = createFileRoute('/daily')({
  component: DailyRoute,
  // `?quest=12` opens an older quest.
  validateSearch: (search: Record<string, unknown>): { quest?: number } => {
    const quest = Number(search.quest);
    return Number.isInteger(quest) && quest > 0 ? { quest } : {};
  },
  staticData: { public: true, compact: true },
});

function DailyRoute() {
  const { quest } = Route.useSearch();
  return <DailyPage quest={quest} />;
}
