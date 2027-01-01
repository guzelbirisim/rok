import { createFileRoute } from '@tanstack/react-router';
import { LeaderboardPage } from '@/features/leaderboard/LeaderboardPage';

export const Route = createFileRoute('/leaderboard')({
  component: LeaderboardRoute,
  validateSearch: (search: Record<string, unknown>): { board?: 'stars' } => (search.board === 'stars' ? { board: 'stars' } : {}),
});

function LeaderboardRoute() {
  const { board } = Route.useSearch();
  return <LeaderboardPage opensOn={board ?? 'ratings'} />;
}
