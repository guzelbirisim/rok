import { createFileRoute } from '@tanstack/react-router';
import { MaintainPage } from '@/features/safety/MaintainPage';

export const Route = createFileRoute('/maintain')({
  component: MaintainPage,
});
