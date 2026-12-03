import { useCallback, useRef, useState } from 'react';

/** One optimistic write: what to show, and the server state it was made against. */
export interface PendingEntry<V> {
  /** Identity of the write; only its own answer may retire it. */
  id: number;
  /** The server state the write was made against (a ply, a rev, a vote round). */
  basis: string | number;
  value: V;
}

/** The value to show: the pending write's, while the server is still at the state it was made against. */
export function visiblePending<V>(entry: PendingEntry<V> | null, basis: string | number): V | null {
  return entry && entry.basis === basis ? entry.value : null;
}

/** Retires the write `id` once the server answered it; an older answer never clears a newer write. */
export function settlePending<V>(entry: PendingEntry<V> | null, id: number): PendingEntry<V> | null {
  return entry?.id === id ? null : entry;
}

export interface PendingWrite<V> {
  /** The optimistic value, or null when there is none for the current server state. */
  pending: V | null;
  /** Shows `value` right away, then sends `write` (resolving false when the server refused it). */
  run: (value: V, write: () => Promise<boolean>) => void;
}

/**
 * Optimistic command reconciliation for mode views. A write shows its value immediately and is
 * retired when its own answer comes back (accepted: the server view now shows it; refused: rolled
 * back), or as soon as the server state moves past `basis`, so a stale guess never lingers.
 */
export function usePendingWrite<V>(basis: string | number): PendingWrite<V> {
  const [entry, setEntry] = useState<PendingEntry<V> | null>(null);
  const counter = useRef(0);
  const run = useCallback(
    (value: V, write: () => Promise<boolean>) => {
      const id = ++counter.current;
      setEntry({ id, basis, value });
      void write().then(() => setEntry((e) => settlePending(e, id)));
    },
    [basis],
  );
  return { pending: visiblePending(entry, basis), run };
}
