import { createFileRoute } from '@tanstack/react-router';
import { ReviewPage } from '@/features/review/ReviewPage';
import { parseReviewSearch } from '@/features/review/search';

export const Route = createFileRoute('/games_/$id_/review')({
  component: ReviewRoute,
  validateSearch: parseReviewSearch,
  staticData: { public: true, game: true, compact: true },
});

function ReviewRoute() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  return <ReviewPage key={id} id={id} search={search} />;
}
