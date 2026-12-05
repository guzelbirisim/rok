import { useEffect, useSyncExternalStore } from 'react';

/**
 * First-time tips wait in line: only the first one on screen shows, the next one once it's dismissed
 * (or its screen goes away). Ids are in the order their banners mounted.
 */
export function enqueueTip(queue: readonly string[], id: string): readonly string[] {
  return queue.includes(id) ? queue : [...queue, id];
}

export function dequeueTip(queue: readonly string[], id: string): readonly string[] {
  return queue.includes(id) ? queue.filter((t) => t !== id) : queue;
}

let queue: readonly string[] = [];
const listeners = new Set<() => void>();

function update(next: readonly string[]) {
  if (next === queue) return;
  queue = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True when the tip `id` (which wants to show while `wanted`) is first in line. */
export function useTipTurn(id: string, wanted: boolean): boolean {
  useEffect(() => {
    if (!wanted) return;
    update(enqueueTip(queue, id));
    return () => update(dequeueTip(queue, id));
  }, [id, wanted]);
  const front = useSyncExternalStore(subscribe, () => queue[0] ?? null);
  return wanted && front === id;
}
