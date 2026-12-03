import { createFileRoute } from '@tanstack/react-router';
import { ComputerPage } from '@/features/computer/ComputerPage';

export const Route = createFileRoute('/computer')({
  component: ComputerPage,
  staticData: { public: true, compact: true },
});
