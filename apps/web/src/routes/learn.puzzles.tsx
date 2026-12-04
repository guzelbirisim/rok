import { createFileRoute } from '@tanstack/react-router';
import { PuzzlesPage, parseTheme } from '@/features/learn/puzzles/PuzzlesPage';

export const Route = createFileRoute('/learn/puzzles')({
  component: PuzzlesRoute,
  // Checked against the theme list inside the lazy screen, so the shared runtime stays out of the first load.
  validateSearch: (search: Record<string, unknown>): { theme?: string } =>
    typeof search.theme === 'string' ? { theme: search.theme } : {},
  staticData: { compact: true },
});

function PuzzlesRoute() {
  const { theme } = Route.useSearch();
  return <PuzzlesPage theme={parseTheme(theme)} />;
}
