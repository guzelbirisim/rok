import { createFileRoute } from '@tanstack/react-router';
import { PlayPage } from '@/features/play/PlayPage';
import { parsePlaySearch } from '@/features/play/search';

export const Route = createFileRoute('/play')({
  component: PlayRoute,
  validateSearch: parsePlaySearch,
});

function PlayRoute() {
  const search = Route.useSearch();
  return <PlayPage search={search} />;
}
