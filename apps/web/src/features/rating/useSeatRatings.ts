import { ratingPool } from '@rok/rules';
import type { SessionView } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';
import { ratingText } from './ratingText';

/** Both players' ratings as they sat down, by user id; empty for games that don't count. */
export function useSeatRatings(session: SessionView): Record<string, string> {
  const trpc = useTRPC();
  const clock = session.mode === 'standard' && session.config.rated ? session.config.timeControl : null;
  const userIds = session.seats.flatMap((s) => s.user?.id ?? []);
  const { data } = useQuery({
    ...trpc.rating.current.queryOptions({ userIds, pool: clock ? ratingPool(clock) : 'rapid' }),
    enabled: clock !== null && userIds.length > 0,
    // The result shows what the game did to them; the seats keep what they were.
    staleTime: Number.POSITIVE_INFINITY,
  });
  return Object.fromEntries(Object.entries(data ?? {}).map(([id, value]) => [id, ratingText(value)]));
}
