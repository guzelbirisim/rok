import { createFileRoute } from '@tanstack/react-router';
import { OpeningsPage } from '@/features/learn/openings/OpeningsPage';

export const Route = createFileRoute('/learn/openings/')({ component: OpeningsPage, staticData: { compact: true } });
