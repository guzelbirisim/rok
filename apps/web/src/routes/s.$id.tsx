import { createFileRoute } from '@tanstack/react-router';
import { SessionScreen } from '@/features/session/SessionScreen';

export const Route = createFileRoute('/s/$id')({
  component: SessionRoute,
  staticData: { compact: true, game: true },
});

function SessionRoute() {
  const { id } = Route.useParams();
  // A new id (rematch) is a new game: remount so nothing carries over.
  return <SessionScreen key={id} id={id} />;
}
