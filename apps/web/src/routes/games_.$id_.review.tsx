import { createFileRoute } from '@tanstack/react-router';
import { ReviewPage } from '@/features/review/ReviewPage';

export const Route = createFileRoute('/games_/$id_/review')({
  component: ReviewRoute,
  staticData: { public: true, game: true },
});

function ReviewRoute() {
  const { id } = Route.useParams();
  return <ReviewPage key={id} id={id} />;
}
