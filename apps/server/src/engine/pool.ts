import { Worker } from 'node:worker_threads';
import { createSearchCollector, type SearchRequest, type SearchResult, searchCommands } from '@rok/rules';
import { type EngineStats, metrics } from '../platform/metrics';
import { type ChessEngine, type ChooseMoveOptions, chooseMoveWith, EngineBusyError, type SearchOptions } from './engine';

const STOCKFISH_WORKER = new URL('./worker.ts', import.meta.url);
const CLOSED_MESSAGE = 'The chess engine was shut down';

export interface EnginePoolOptions {
  /** Engines that may run at once (default 2). Each is one worker thread, started on first need. */
  size?: number;
  /** Worker script speaking UCI over postMessage (default: Stockfish). */
  workerUrl?: URL;
  /** Randomness for the low levels' move picks; returns [0, 1). */
  random?: () => number;
  /** How long an engine may take to start (default 30 s). */
  startTimeoutMs?: number;
  /** How long a search may run beyond its movetime before its engine is restarted (default 30 s). */
  searchGraceMs?: number;
  /** Searches that may wait in the queue at once, across all owners (default 32). */
  maxQueued?: number;
  /** Searches one owner may have waiting at once (default 4). */
  maxQueuedPerOwner?: number;
  /** How long a search may wait for an engine before it gives up as busy (default 30 s). */
  maxWaitMs?: number;
  /**
   * How long a low-priority search waits behind normal ones before it takes its normal round-robin
   * turn (default 5 s). This bounds how long background work (daily move quality) can be starved.
   */
  lowPriorityAgeMs?: number;
  /** Clock for the low-priority age (ms); injectable for tests. */
  now?: () => number;
}

interface Job {
  req: SearchRequest;
  owner: string;
  /** Background work: served only when no normal search waits, until it has waited `lowPriorityAgeMs`. */
  low: boolean;
  queuedAt: number;
  signal: AbortSignal | undefined;
  thread: EngineThread | null;
  /** Gives up on a job that waited too long in the queue. */
  waitTimer: NodeJS.Timeout | undefined;
  resolve(result: SearchResult): void;
  reject(err: unknown): void;
}

/** One Stockfish worker thread. Runs one exchange at a time; the pool guarantees that. */
class EngineThread {
  readonly ready: Promise<void>;
  busy = false;
  dead = false;
  private readonly worker: Worker;
  private readonly exited: Promise<void>;
  private readonly options = new Map<string, string>();
  private readonly onDeath: (thread: EngineThread) => void;
  private pending: { done(line: string): boolean; resolve(): void; reject(err: Error): void; timer: NodeJS.Timeout } | null = null;

  constructor(url: URL, startTimeoutMs: number, onDeath: (thread: EngineThread) => void) {
    this.onDeath = onDeath;
    this.worker = new Worker(url);
    const exited = Promise.withResolvers<void>();
    this.exited = exited.promise;
    this.worker.once('exit', () => exited.resolve());
    this.worker.on('message', (line: unknown) => {
      if (typeof line === 'string') this.receive(line);
    });
    // A worker can throw any value, not only an Error.
    this.worker.on('error', (err) => this.die(err instanceof Error ? err : new Error(String(err))));
    this.worker.on('exit', (code) => this.die(new Error(`The chess engine stopped (exit code ${code})`)));
    this.ready = this.start(startTimeoutMs);
  }

  async search(req: SearchRequest, graceMs: number): Promise<SearchResult> {
    const collector = createSearchCollector();
    let result: SearchResult | undefined;
    const done = (line: string) => {
      result = collector.push(line);
      return result !== undefined;
    };
    await this.exchange(searchCommands(req, this.options), done, (req.movetime ?? 0) + graceMs, 'The chess engine stopped responding');
    return result!;
  }

  /** Ends the running search early; it still finishes with a `bestmove`. */
  stop(): void {
    if (this.pending && !this.dead) this.worker.postMessage('stop');
  }

  terminate(reason: Error): Promise<void> {
    this.die(reason);
    return this.exited;
  }

  private async start(timeoutMs: number): Promise<void> {
    const message = 'The chess engine took too long to start';
    await this.exchange(['uci'], (l) => l === 'uciok', timeoutMs, message);
    await this.exchange(['isready'], (l) => l === 'readyok', timeoutMs, message);
  }

  /** Sends commands and resolves once `done` accepts an output line. Kills the engine if that takes over `timeoutMs`. */
  private exchange(commands: string[], done: (line: string) => boolean, timeoutMs: number, timeoutMessage: string): Promise<void> {
    if (this.dead) return Promise.reject(new Error('The chess engine is not running'));
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    const timer = setTimeout(() => this.die(new Error(timeoutMessage)), timeoutMs);
    this.pending = { done, resolve, reject, timer };
    for (const command of commands) this.worker.postMessage(command);
    return promise;
  }

  private receive(line: string): void {
    const pending = this.pending;
    if (!pending?.done(line)) return;
    clearTimeout(pending.timer);
    this.pending = null;
    pending.resolve();
  }

  private die(err: Error): void {
    if (this.dead) return;
    this.dead = true;
    const pending = this.pending;
    this.pending = null;
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(err);
    }
    void this.worker.terminate();
    this.onDeath(this);
  }
}

/**
 * Stockfish on worker threads, so searches never block the event loop. Searches run on up to
 * `size` engines; waiting ones are served round-robin per owner, and the queue is bounded overall,
 * per owner and in waiting time (EngineBusyError). A crashed or stuck engine is replaced.
 */
export class EnginePool implements ChessEngine {
  private readonly size: number;
  private readonly workerUrl: URL;
  private readonly random: () => number;
  private readonly startTimeoutMs: number;
  private readonly searchGraceMs: number;
  private readonly maxQueued: number;
  private readonly maxQueuedPerOwner: number;
  private readonly maxWaitMs: number;
  private readonly lowPriorityAgeMs: number;
  private readonly now: () => number;
  private readonly threads: EngineThread[] = [];
  /** Waiting jobs per owner; the Map's order is the round-robin order (a served owner moves to the back). */
  private readonly queues = new Map<string, Job[]>();
  private queued = 0;
  private anonymous = 0;
  private closed = false;

  constructor(options: EnginePoolOptions = {}) {
    this.size = Math.max(1, options.size ?? 2);
    this.workerUrl = options.workerUrl ?? STOCKFISH_WORKER;
    this.random = options.random ?? Math.random;
    this.startTimeoutMs = options.startTimeoutMs ?? 30_000;
    this.searchGraceMs = options.searchGraceMs ?? 30_000;
    this.maxQueued = options.maxQueued ?? 32;
    this.maxQueuedPerOwner = options.maxQueuedPerOwner ?? 4;
    this.maxWaitMs = options.maxWaitMs ?? 30_000;
    this.lowPriorityAgeMs = options.lowPriorityAgeMs ?? 5_000;
    this.now = options.now ?? Date.now;
  }

  search(req: SearchRequest, options: SearchOptions = {}): Promise<SearchResult> {
    const { signal } = options;
    if (this.closed) return Promise.reject(new Error(CLOSED_MESSAGE));
    if (signal?.aborted) return Promise.reject(signal.reason);
    const owner = options.owner ?? `anonymous:${++this.anonymous}`;
    const waiting = this.queues.get(owner);
    if (this.queued >= this.maxQueued || (waiting?.length ?? 0) >= this.maxQueuedPerOwner) {
      metrics.engineBusy();
      return Promise.reject(new EngineBusyError());
    }
    const { promise, resolve, reject } = Promise.withResolvers<SearchResult>();
    const onAbort = () => this.abort(job);
    const settle = () => {
      signal?.removeEventListener('abort', onAbort);
      clearTimeout(job.waitTimer);
    };
    const job: Job = {
      req,
      owner,
      low: options.priority === 'low',
      queuedAt: this.now(),
      signal,
      thread: null,
      waitTimer: undefined,
      resolve(result) {
        settle();
        resolve(result);
      },
      reject(err) {
        settle();
        reject(err);
      },
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    job.waitTimer = setTimeout(() => {
      if (!this.unqueue(job)) return;
      metrics.engineBusy();
      job.reject(new EngineBusyError());
    }, this.maxWaitMs);
    if (waiting) waiting.push(job);
    else this.queues.set(owner, [job]);
    this.queued++;
    this.dispatch();
    return promise;
  }

  chooseMove(fen: string, level: number, options: ChooseMoveOptions = {}): Promise<string | null> {
    return chooseMoveWith(this, fen, level, options, this.random);
  }

  /** Load right now, for metrics. */
  stats(): EngineStats {
    return { queued: this.queued, busy: this.threads.filter((t) => t.busy).length, workers: this.threads.length };
  }

  /** Rejects queued and running searches and stops every engine. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const reason = new Error(CLOSED_MESSAGE);
    const waiting = [...this.queues.values()].flat();
    this.queues.clear();
    this.queued = 0;
    for (const job of waiting) job.reject(reason);
    // Copy: each terminated thread removes itself from `threads`.
    await Promise.all([...this.threads].map((t) => t.terminate(reason)));
  }

  private abort(job: Job): void {
    if (!this.unqueue(job)) job.thread?.stop();
    job.reject(job.signal?.reason);
  }

  /** Takes a job out of the queue; false if it was not waiting (already running or done). */
  private unqueue(job: Job): boolean {
    const jobs = this.queues.get(job.owner);
    const i = jobs?.indexOf(job) ?? -1;
    if (!jobs || i < 0) return false;
    jobs.splice(i, 1);
    if (jobs.length === 0) this.queues.delete(job.owner);
    this.queued--;
    return true;
  }

  /**
   * The next job, round-robin across owners. An owner whose next job is low priority is skipped
   * while any normal job waits, unless that low job has waited `lowPriorityAgeMs` (then it is
   * served like a normal one, so background work can't starve forever).
   */
  private nextJob(): Job | undefined {
    const now = this.now();
    let lowOwner: string | undefined;
    for (const [owner, jobs] of this.queues) {
      const head = jobs[0]!;
      if (head.low && now - head.queuedAt < this.lowPriorityAgeMs) {
        lowOwner ??= owner;
        continue;
      }
      return this.take(owner, jobs);
    }
    return lowOwner === undefined ? undefined : this.take(lowOwner, this.queues.get(lowOwner)!);
  }

  private take(owner: string, jobs: Job[]): Job {
    const job = jobs.shift()!;
    this.queues.delete(owner);
    if (jobs.length > 0) this.queues.set(owner, jobs);
    this.queued--;
    return job;
  }

  private dispatch(): void {
    while (this.queued > 0 && !this.closed) {
      const thread = this.idleThread();
      if (!thread) return;
      const job = this.nextJob()!;
      clearTimeout(job.waitTimer);
      metrics.engineWait(this.now() - job.queuedAt);
      void this.run(thread, job);
    }
  }

  private idleThread(): EngineThread | null {
    const idle = this.threads.find((t) => !t.busy && !t.dead);
    if (idle) return idle;
    if (this.threads.length >= this.size) return null;
    const thread = new EngineThread(this.workerUrl, this.startTimeoutMs, (dead) => this.forget(dead));
    this.threads.push(thread);
    return thread;
  }

  private forget(thread: EngineThread): void {
    const i = this.threads.indexOf(thread);
    if (i >= 0) this.threads.splice(i, 1);
    // Queued work moves on to a replacement engine.
    queueMicrotask(() => this.dispatch());
  }

  private async run(thread: EngineThread, job: Job): Promise<void> {
    thread.busy = true;
    job.thread = thread;
    try {
      await thread.ready;
      // Aborted while the engine was starting: the job was already rejected.
      if (job.signal?.aborted) return;
      const searched = metrics.engineSearch();
      job.resolve(await thread.search(job.req, this.searchGraceMs));
      searched();
    } catch (err) {
      job.reject(err);
    } finally {
      thread.busy = false;
      this.dispatch();
    }
  }
}
