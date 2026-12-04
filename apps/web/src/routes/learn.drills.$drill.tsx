import { createFileRoute } from '@tanstack/react-router';
import { DrillPage } from '@/features/learn/endgames/DrillPage';

export const Route = createFileRoute('/learn/drills/$drill')({ component: DrillRoute });

function DrillRoute() {
  const { drill } = Route.useParams();
  return <DrillPage key={drill} id={drill} />;
}
