import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/lib/trpc';
import { StreakChip } from '@/ui/kit/StreakChip';

/** The day streak in the profile chip. Lazily loaded by the top bar. */
export function ShellStreak() {
  const trpc = useTRPC();
  const streak = useQuery({ ...trpc.daily.today.queryOptions(), select: (t) => t.streak });
  if (streak.data === undefined) return null;
  return <StreakChip count={streak.data} className="h-auto border-0 bg-transparent p-0 shadow-none" />;
}
