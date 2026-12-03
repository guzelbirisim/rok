import { createFileRoute } from '@tanstack/react-router';
import { parsePlaySearch } from '@/features/play/search';
import { TournamentsPage } from '@/features/tournaments/TournamentsPage';

export const Route = createFileRoute('/tournaments/')({
  component: TournamentsRoute,
  validateSearch: (search: Record<string, unknown>): { room?: string } => {
    const { room } = parsePlaySearch(search);
    return room ? { room } : {};
  },
});

function TournamentsRoute() {
  const { room } = Route.useSearch();
  return <TournamentsPage room={room} />;
}
