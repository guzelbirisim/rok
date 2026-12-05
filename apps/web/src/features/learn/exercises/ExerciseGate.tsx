import { useLingui } from '@lingui/react/macro';
import type { ReactNode } from 'react';
import { LoadError } from '@/features/games/LoadError';
import { Skeleton } from '@/ui/skeleton';

/** Loading and error states for an exercise set; renders `children` once the set is there. */
export function ExerciseGate({
  query,
  ready,
  children,
}: {
  query: { isError: boolean; error: unknown; refetch: () => unknown };
  ready: boolean;
  children: () => ReactNode;
}) {
  const { t } = useLingui();
  if (query.isError) return <LoadError error={query.error} notFoundTitle={t`No exercises yet`} onRetry={() => void query.refetch()} />;
  if (!ready) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  return <>{children()}</>;
}
