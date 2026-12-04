import { createFileRoute } from '@tanstack/react-router';
import { PlanPage } from '@/features/learn/coach/PlanPage';

export const Route = createFileRoute('/learn/plan')({ component: PlanPage });
