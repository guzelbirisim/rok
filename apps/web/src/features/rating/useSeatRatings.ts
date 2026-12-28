import type { SessionView } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';
import { ratingText } from './ratingText';

/** Both players' ratings (this server's in a Discord server) as they sat down, by user id; empty for games that don't count. */
export function useSeatRatings(session: SessionView): Record<string, string> {
  const trpc = useTRPC();
  const { data } = useQuery({
    ...trpc.rating.seats.queryOptions({ sessionId: session.id }),
    enabled: session.mode === 'standard' && !!session.config.rated && session.status !== 'waiting',
    // The result shows what the game did to them; the seats keep what they were.
    staleTime: Number.POSITIVE_INFINITY,
  });
  return Object.fromEntries(Object.entries(data ?? {}).map(([id, value]) => [id, ratingText(value)]));
}
