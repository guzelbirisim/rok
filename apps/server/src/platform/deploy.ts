import type { ServerInfo } from '@rok/shared';
import { z } from 'zod';
import { UserError } from '../i18n';
import type { TimeSource } from '../sessions/time';
import type { EventBus } from './events';

declare module './events' {
  interface AppEvents {
    /** A drain started, ended (by hand or expiry) or got a new end. */
    'server.drain': { draining: ServerInfo['draining'] };
  }
}

/** Topic of `server.watch`: drain changes and the restart announcement. */
export const SERVER_TOPIC = 'server';

export const DRAIN_DEFAULT_MINUTES = 20;
export const DRAIN_MAX_MINUTES = 30;

/** How long the "updating" message gets to reach the sockets before they close. */
export const UPDATING_FLUSH_MS = 250;

export interface DeployStateDeps {
  events: EventBus;
  time: TimeSource;
  version: string;
}

/**
 * Deploy coordination. Before a deploy, Ops drains the server (POST /drain on the metrics port):
 * running games go on, new ones are refused, every client shows a small banner, and the drain ends
 * by itself so a failed deploy never leaves the server closed. On SIGTERM `markUpdating` tells every
 * client to show the updating screen before the sockets close.
 */
export class DeployState {
  readonly version: string;
  private readonly events: EventBus;
  private readonly time: TimeSource;
  private until: number | null = null;
  private timer: unknown = null;
  private restarting = false;

  constructor(deps: DeployStateDeps) {
    this.events = deps.events;
    this.time = deps.time;
    this.version = deps.version;
  }

  get draining(): ServerInfo['draining'] {
    return this.until === null ? null : { until: new Date(this.until).toISOString() };
  }

  /** True once the process got SIGTERM. */
  get updating(): boolean {
    return this.restarting;
  }

  info(): ServerInfo {
    return { version: this.version, draining: this.draining };
  }

  /** Starts draining, or moves the end of a running drain to `minutes` from now. */
  drain(minutes: number = DRAIN_DEFAULT_MINUTES): void {
    const ms = Math.min(minutes, DRAIN_MAX_MINUTES) * 60_000;
    this.set(this.time.now() + ms);
  }

  /** Ends a drain (a cancelled or failed deploy). Nothing happens when not draining. */
  undrain(): void {
    if (this.until !== null) this.set(null);
  }

  /** Refuses to begin a new game, table, challenge or tournament while draining. */
  assertAccepting(): void {
    if (this.until !== null) {
      throw new UserError('SERVICE_UNAVAILABLE', /*i18n*/ 'A short update is coming. New games can start again in a few minutes.');
    }
  }

  /** The process is about to stop: every `server.watch` sends `server.updating`. */
  markUpdating(): void {
    this.restarting = true;
    this.events.notify(SERVER_TOPIC);
  }

  stop(): void {
    if (this.timer !== null) this.time.clearTimeout(this.timer);
    this.timer = null;
  }

  private set(until: number | null): void {
    this.stop();
    this.until = until;
    if (until !== null) this.timer = this.time.setTimeout(() => this.undrain(), Math.max(0, until - this.time.now()));
    this.events.emit('server.drain', { draining: this.draining });
    this.events.notify(SERVER_TOPIC);
  }
}

const drainQuery = z.object({
  off: z.enum(['1', 'true']).optional(),
  minutes: z.coerce.number().positive().optional(),
});

export interface DrainResponse {
  status: number;
  body: { draining: boolean; until: string | null; liveSessions: number } | { error: string };
}

/**
 * POST /drain on the metrics port: `minutes` (query or JSON body, default 20, at most 30) starts or
 * extends a drain, `off=1` ends it. Answers the drain state and how many games are still running.
 */
export function handleDrainRequest(
  deploy: DeployState,
  liveSessions: () => number,
  query: URLSearchParams,
  rawBody: string,
): DrainResponse {
  let body: unknown = {};
  if (rawBody.trim() !== '') {
    try {
      body = JSON.parse(rawBody);
    } catch {
      return { status: 400, body: { error: 'Body must be JSON, like {"minutes": 20}' } };
    }
  }
  const fromBody = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const parsed = drainQuery.safeParse({
    off: query.get('off') ?? (fromBody.off === true || fromBody.off === 1 ? '1' : undefined),
    minutes: query.get('minutes') ?? fromBody.minutes,
  });
  if (!parsed.success) return { status: 400, body: { error: 'minutes must be a positive number; off must be 1' } };
  if (parsed.data.off) deploy.undrain();
  else deploy.drain(parsed.data.minutes);
  const draining = deploy.draining;
  return { status: 200, body: { draining: draining !== null, until: draining?.until ?? null, liveSessions: liveSessions() } };
}
