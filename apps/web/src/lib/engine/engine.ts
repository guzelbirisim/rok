import { createSearchCollector, type EngineLine, type SearchRequest, type SearchResult, searchCommands } from '@rok/rules';

/**
 * Lite, single-threaded Stockfish: the threaded builds need SharedArrayBuffer (COOP/COEP),
 * which Discord's iframe doesn't give us. Copied to public/engine by scripts/copy-engine.mjs;
 * the script finds its .wasm by swapping the .js extension of its own URL.
 */
export const ENGINE_URL = '/engine/stockfish-19-lite-single.js';

const INIT_TIMEOUT_MS = 30_000;

export interface BrowserSearchRequest extends SearchRequest {
  /** Aborting stops the search (or skips it if still queued) and rejects with an AbortError. */
  signal?: AbortSignal;
  /** The current best lines, best first (one per MultiPV slot), each time the engine updates one. */
  onLines?: (lines: EngineLine[]) => void;
}

/** Typed UCI wrapper over one Stockfish Web Worker. Requests run one at a time, in order. */
export class Engine {
  readonly ready: Promise<void>;
  private readonly worker: Worker;
  private queue: Promise<unknown> = Promise.resolve();
  private listener: ((line: string) => boolean) | null = null;
  private reject: ((err: Error) => void) | null = null;
  private failure: Error | null = null;
  private readonly options = new Map<string, string>();

  constructor(url = ENGINE_URL) {
    this.worker = new Worker(url);
    this.worker.onmessage = (e: MessageEvent) => {
      // The worker also posts download-progress objects; UCI output is always a string.
      if (typeof e.data !== 'string') return;
      for (const line of e.data.split('\n')) {
        if (this.listener?.(line)) {
          this.listener = null;
          this.reject = null;
        }
      }
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.fail(new Error(e.message || "The computer couldn't start"));
    };
    this.ready = this.enqueue(() => this.init());
  }

  get failed(): boolean {
    return this.failure !== null;
  }

  /** Resets the engine's memory between unrelated games. */
  newGame(): Promise<void> {
    return this.enqueue(() => this.exchange(['ucinewgame', 'isready'], (l) => l === 'readyok'));
  }

  search(req: BrowserSearchRequest): Promise<SearchResult> {
    return this.enqueue(async () => {
      throwIfAborted(req.signal);
      const collector = createSearchCollector(req.onLines);
      let result: SearchResult | undefined;
      const stop = () => this.worker.postMessage('stop');
      req.signal?.addEventListener('abort', stop, { once: true });
      try {
        await this.exchange(searchCommands(req, this.options), (line) => {
          result = collector.push(line);
          return result !== undefined;
        });
      } finally {
        req.signal?.removeEventListener('abort', stop);
      }
      throwIfAborted(req.signal);
      return result!;
    });
  }

  terminate(): void {
    this.fail(new Error('The computer was stopped'));
  }

  private async init(): Promise<void> {
    const timer = setTimeout(() => this.fail(new Error('The computer took too long to load')), INIT_TIMEOUT_MS);
    try {
      await this.exchange(['uci'], (l) => l === 'uciok');
      await this.exchange(['isready'], (l) => l === 'readyok');
    } finally {
      clearTimeout(timer);
    }
  }

  /** Sends commands and resolves once `done` returns true for an output line. */
  private exchange(commands: string[], done: (line: string) => boolean): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    this.reject = reject;
    this.listener = (line) => {
      if (!done(line)) return false;
      resolve();
      return true;
    };
    for (const c of commands) this.worker.postMessage(c);
    return promise;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private fail(err: Error): void {
    if (this.failure) return;
    this.failure = err;
    this.worker.terminate();
    this.listener = null;
    this.reject?.(err);
    this.reject = null;
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('The search was cancelled', 'AbortError');
}

let shared: Engine | null = null;

/** The app-wide engine, created on first use (and again after a failure). */
export function getEngine(): Engine {
  if (!shared || shared.failed) shared = new Engine();
  return shared;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}
