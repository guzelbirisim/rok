import { EventEmitter, on } from 'node:events';
import { captureError } from './errors';

/**
 * Typed in-process events between modules (low volume: things that happened). Modules add
 * their own by augmenting this interface from their folder:
 *
 *   declare module '../../platform/events' { interface AppEvents { 'daily.finished': { userId: string } } }
 *
 * For "something you display changed, re-render it" use the keyed, coalescing `notify`/`changes`
 * pair instead: it never queues more than one pending wake-up per subscriber.
 */
export interface AppEvents {
  /** The room stayed empty past its grace period and was discarded. */
  'room.closed': { roomId: string };
  /** A user's first room connection opened, or their last one closed (after the grace period). */
  'user.presence': { userId: string; online: boolean };
}

export type AppEventName = keyof AppEvents;

/** A coalescing change feed for one topic; see EventBus.changes. */
export class ChangeFeed implements AsyncIterableIterator<void> {
  private dirty = false;
  private closed = false;
  private wake: ((r: IteratorResult<void>) => void) | null = null;
  private readonly unregister: () => void;

  constructor(register: (feed: ChangeFeed) => () => void, signal: AbortSignal | undefined) {
    this.unregister = register(this);
    signal?.addEventListener('abort', () => this.close(), { once: true });
    if (signal?.aborted) this.close();
  }

  /** Called by the bus: marks the feed dirty and wakes a pending `next()`. */
  touch(): void {
    if (this.closed) return;
    if (this.wake) {
      const wake = this.wake;
      this.wake = null;
      wake({ value: undefined, done: false });
    } else {
      this.dirty = true;
    }
  }

  next(): Promise<IteratorResult<void>> {
    if (this.closed) return Promise.resolve({ value: undefined, done: true });
    if (this.dirty) {
      this.dirty = false;
      return Promise.resolve({ value: undefined, done: false });
    }
    const { promise, resolve } = Promise.withResolvers<IteratorResult<void>>();
    this.wake = resolve;
    return promise;
  }

  return(): Promise<IteratorResult<void>> {
    this.close();
    return Promise.resolve({ value: undefined, done: true });
  }

  /** Stops the feed and unregisters it; safe to call more than once. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.unregister();
    this.wake?.({ value: undefined, done: true });
    this.wake = null;
  }

  [Symbol.asyncIterator](): ChangeFeed {
    return this;
  }
}

export class EventBus {
  private readonly emitter = new EventEmitter();
  private readonly feeds = new Map<string, Set<ChangeFeed>>();

  constructor() {
    // Every live subscription adds a listener; there is no meaningful cap.
    this.emitter.setMaxListeners(0);
  }

  emit<K extends AppEventName>(type: K, payload: AppEvents[K]): void {
    this.emitter.emit(type, payload);
  }

  /** Listener errors are logged, never thrown into the code that emitted the event. */
  on<K extends AppEventName>(type: K, listener: (payload: AppEvents[K]) => void): () => void {
    const safe = (payload: AppEvents[K]) => {
      try {
        listener(payload);
      } catch (err) {
        console.error(`Listener for ${type} failed`, err);
        captureError(err, { job: 'event-listener', event: type });
      }
    };
    this.emitter.on(type, safe);
    return () => this.emitter.off(type, safe);
  }

  /**
   * Typed events as an async stream. Listening starts when this is called, so events fired while
   * the caller is still yielding an initial snapshot are buffered, not lost. Ends when `signal` aborts.
   */
  stream<K extends AppEventName>(
    type: K,
    signal: AbortSignal | undefined,
    filter?: (payload: AppEvents[K]) => boolean,
  ): AsyncGenerator<AppEvents[K]> {
    const source = on(this.emitter, type, { signal });
    return (async function* () {
      try {
        for await (const [payload] of source) {
          const event = payload as AppEvents[K];
          if (!filter || filter(event)) yield event;
        }
      } catch (err) {
        if (!(err instanceof Error && err.name === 'AbortError')) throw err;
      }
    })();
  }

  /** Marks `topic` (e.g. `room:<id>`, `session:<id>`) as changed for everyone watching it. */
  notify(topic: string): void {
    for (const feed of this.feeds.get(topic) ?? []) feed.touch();
  }

  /**
   * Wakes once per batch of `notify` calls for any of `topics`. Registered immediately, so changes made while the
   * caller yields its first snapshot are not missed. Close it in `finally` (it also closes on abort).
   */
  changes(topics: string | readonly string[], signal: AbortSignal | undefined): ChangeFeed {
    const all = typeof topics === 'string' ? [topics] : topics;
    return new ChangeFeed((feed) => {
      for (const topic of all) {
        const set = this.feeds.get(topic);
        if (set) set.add(feed);
        else this.feeds.set(topic, new Set([feed]));
      }
      return () => {
        for (const topic of all) {
          const set = this.feeds.get(topic);
          set?.delete(feed);
          if (set?.size === 0) this.feeds.delete(topic);
        }
      };
    }, signal);
  }
}
