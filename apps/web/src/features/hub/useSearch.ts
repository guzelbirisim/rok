import type { MatchTime } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { create } from 'zustand';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';

interface SearchPick {
  /** Clocks for the next search, kept for this visit. */
  times: MatchTime[];
  setTimes(times: MatchTime[]): void;
}

export const useSearchPick = create<SearchPick>()((set) => ({ times: ['5+0'], setTimes: (times) => set({ times }) }));

/** Start, change and stop Find an opponent. The search itself lives in the hub. */
export function useSearchActions() {
  const trpc = useTRPC();
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const start = useMutation(trpc.hub.search.mutationOptions({ onError }));
  const stop = useMutation(trpc.hub.stopSearch.mutationOptions({ onError }));
  return {
    pending: start.isPending || stop.isPending,
    search(times: MatchTime[]) {
      track('find_opponent', { action: 'search' });
      start.mutate({ times });
    },
    stop() {
      track('find_opponent', { action: 'stop' });
      stop.mutate();
    },
  };
}
