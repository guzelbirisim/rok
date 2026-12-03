import { createFileRoute } from '@tanstack/react-router';
import { TournamentPage } from '@/features/tournaments/TournamentPage';

export const Route = createFileRoute('/tournaments/$id')({
  component: TournamentRoute,
  staticData: { compact: true },
});

function TournamentRoute() {
  const { id } = Route.useParams();
  return <TournamentPage key={id} id={id} />;
}
