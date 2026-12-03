import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';

/** A tiny status for the home tile: "Won", "Playing", "#7" (not played yet), or nothing while loading. */
export function useDailyTag(): string | undefined {
  const trpc = useTRPC();
  const { data } = useQuery(trpc.daily.today.queryOptions());
  if (!data) return undefined;
  const status = data.myAttempt?.status;
  if (status === 'won') return data.streak > 1 ? `Won · ${data.streak} streak` : 'Won';
  if (status === 'failed') return 'Done';
  if (status === 'playing' || data.unfinished) return 'Playing';
  return `#${data.number}`;
}
