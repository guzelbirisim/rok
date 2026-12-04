import { createFileRoute } from '@tanstack/react-router';
import { parseWatchSearch } from '@/features/watch/search';
import { WatchPage } from '@/features/watch/WatchPage';

export const Route = createFileRoute('/watch')({
  component: WatchRoute,
  validateSearch: parseWatchSearch,
  staticData: { compact: true, game: true },
});

function WatchRoute() {
  const search = Route.useSearch();
  return <WatchPage focus={search.focus} tournament={search.tournament} room={search.room} />;
}
