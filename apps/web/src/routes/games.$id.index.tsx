import { createFileRoute } from '@tanstack/react-router';
import { ReplayPage } from '@/features/replay/ReplayPage';

export const Route = createFileRoute('/games/$id/')({
  component: ReplayRoute,
  staticData: { public: true, compact: true },
});

function ReplayRoute() {
  const { id } = Route.useParams();
  return <ReplayPage key={id} id={id} />;
}
