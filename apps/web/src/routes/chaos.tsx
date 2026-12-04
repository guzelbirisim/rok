import { createFileRoute } from '@tanstack/react-router';
import { ChaosPage } from '@/features/chaos/ChaosPage';
import { parsePlaySearch } from '@/features/play/search';

export const Route = createFileRoute('/chaos')({
  component: ChaosRoute,
  validateSearch: parsePlaySearch,
});

function ChaosRoute() {
  const { room } = Route.useSearch();
  return <ChaosPage roomCode={room} />;
}
