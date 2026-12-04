import { createFileRoute } from '@tanstack/react-router';
import { RepertoirePage } from '@/features/learn/openings/RepertoirePage';

export const Route = createFileRoute('/learn/repertoire/')({ component: RepertoirePage, staticData: { compact: true } });
