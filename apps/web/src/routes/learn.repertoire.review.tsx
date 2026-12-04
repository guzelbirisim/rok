import { createFileRoute } from '@tanstack/react-router';
import { ReviewPage } from '@/features/learn/openings/ReviewPage';

export const Route = createFileRoute('/learn/repertoire/review')({ component: ReviewPage, staticData: { compact: true } });
