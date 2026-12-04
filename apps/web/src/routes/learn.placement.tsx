import { createFileRoute } from '@tanstack/react-router';
import { PlacementPage } from '@/features/learn/puzzles/PlacementPage';

export const Route = createFileRoute('/learn/placement')({ component: PlacementPage, staticData: { compact: true } });
