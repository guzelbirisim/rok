import { useCallback, useEffect } from 'react';
import { create } from 'zustand';

/** A new premove, null to forget it, or a function of the one queued now (like a `useState` setter). */
export type PremoveUpdate<T> = T | null | ((queued: T | null) => T | null);

const usePremoveStore = create<{ queued: Record<string, unknown> }>()(() => ({ queued: {} }));

function update<T>(id: string, next: PremoveUpdate<T>): void {
  usePremoveStore.setState(({ queued }) => {
    const value = typeof next === 'function' ? (next as (queued: T | null) => T | null)((queued[id] as T | undefined) ?? null) : next;
    const { [id]: _, ...rest } = queued;
    return { queued: value === null ? rest : { ...rest, [id]: value } };
  });
}

/**
 * The premove queued for `id` (a session, or one board of it), like `useState` but kept outside the view:
 * Discord switching between PiP and the full view swaps a mode's CompactView for its GameView, and a
 * premove held in either one's own state was lost with it. Every view of a game passes the same id.
 * Null while `on` is false; turning premoves off, leaving the game or the game ending forgets it.
 */
export function useQueuedPremove<T>(id: string, on: boolean): [T | null, (next: PremoveUpdate<T>) => void] {
  const stored = usePremoveStore((s) => (s.queued[id] as T | undefined) ?? null);
  const set = useCallback((next: PremoveUpdate<T>) => update(id, next), [id]);
  useEffect(() => {
    if (!on && stored !== null) update(id, null);
  }, [on, stored, id]);
  return [on ? stored : null, set];
}
