import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';

/** The one query behind every Learn home tab. */
export function useLearnOverview() {
  const trpc = useTRPC();
  return useQuery(trpc.learn.overview.queryOptions());
}
