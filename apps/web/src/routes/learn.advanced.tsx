import { createFileRoute } from '@tanstack/react-router';
import { AdvancedPage } from '@/features/learn/home/AdvancedPage';

export const Route = createFileRoute('/learn/advanced')({ component: AdvancedPage, staticData: { compact: true } });
