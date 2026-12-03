import { createFileRoute } from '@tanstack/react-router';
import { HomeHub } from '@/features/home/HomeHub';

export const Route = createFileRoute('/')({
  component: HomeHub,
  staticData: { public: true },
});
