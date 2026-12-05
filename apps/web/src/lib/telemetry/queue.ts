// Shell code: no imports, so the first load only pays for this file.

/** Transport limits from the telemetry spec (mirrors `TELEMETRY_LIMITS` in @rok/shared, checked by a test). */
export const FLUSH_MS = 10_000;
export const MAX_BATCH_EVENTS = 50;
export const MAX_BATCH_BYTES = 32 * 1024;
export const MAX_QUEUE = 500;

export interface QueueDeps<E> {
  /** Posts one batch. `hidden` means the page is going away: use sendBeacon. */
  send(body: string, hidden: boolean): void;
  /** The request body for a batch. */
  serialize(events: E[]): string;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(timer: unknown): void;
  /** False while sending is pointless (offline): events wait, and the oldest drop past 500. */
  canSend(): boolean;
}

export interface TelemetryQueue<E> {
  push(event: E): void;
  /** Sends everything queued, in batches within the limits. */
  flush(hidden?: boolean): void;
  /** Forgets queued events (the setting was turned off). */
  clear(): void;
  readonly size: number;
}

const encoder = new TextEncoder();

/**
 * In-memory batching: flushes 10 s after the first queued event or as soon as 50 are waiting. While
 * sending can't work the events wait, and when the queue is full the oldest go first, so a long
 * offline stretch can't grow memory.
 */
export function createQueue<E>(deps: QueueDeps<E>): TelemetryQueue<E> {
  let queue: E[] = [];
  let timer: unknown = null;

  function schedule(): void {
    timer ??= deps.setTimer(() => {
      timer = null;
      flush();
    }, FLUSH_MS);
  }

  function flush(hidden = false): void {
    if (!deps.canSend()) {
      if (queue.length > 0) schedule();
      return;
    }
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
    while (queue.length > 0) {
      const batch = takeBatch();
      if (batch.length > 0) deps.send(deps.serialize(batch), hidden);
    }
  }

  /** Takes up to 50 events from the front whose body fits in 32 KB. An event too big on its own is dropped. */
  function takeBatch(): E[] {
    let count = Math.min(queue.length, MAX_BATCH_EVENTS);
    while (count > 0 && encoder.encode(deps.serialize(queue.slice(0, count))).length > MAX_BATCH_BYTES) count = Math.floor(count / 2);
    if (count === 0) {
      queue.shift();
      return [];
    }
    const batch = queue.slice(0, count);
    queue = queue.slice(count);
    return batch;
  }

  return {
    push(event) {
      queue.push(event);
      if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
      if (queue.length >= MAX_BATCH_EVENTS) flush();
      else schedule();
    },
    flush,
    clear() {
      if (timer !== null) deps.clearTimer(timer);
      timer = null;
      queue = [];
    },
    get size() {
      return queue.length;
    },
  };
}
