import { createFileRoute } from '@tanstack/react-router';
import { DailyPage } from '@/features/daily/DailyPage';

export const Route = createFileRoute('/daily')({
  component: DailyPage,
  staticData: { public: true, compact: true },
});
