import { TELEMETRY_LIMITS, telemetryBatchSchema } from '@rok/shared';
import type { FastifyInstance } from 'fastify';
import { metrics } from '../../platform/metrics';
import type { Services } from '../../services';
import { systemTime, type TimeSource } from '../../sessions/time';

const WINDOW_MS = 60_000;

/**
 * Batches per minute, per connection: one launch (session id) may send `perSession`, and one
 * connection `perConnection` in total. Two levels because a proxy in front of us may carry many
 * players over one connection, while a single client could make up session ids.
 */
export class BatchLimiter {
  private readonly perSession: number;
  private readonly perConnection: number;
  private readonly time: TimeSource;
  private readonly windows = new WeakMap<object, { start: number; total: number; sessions: Map<string, number> }>();

  constructor(time: TimeSource, perSession = 20, perConnection = 300) {
    this.time = time;
    this.perSession = perSession;
    this.perConnection = perConnection;
  }

  allow(connection: object, sid: string): boolean {
    const now = this.time.now();
    let window = this.windows.get(connection);
    if (!window || now - window.start >= WINDOW_MS) {
      window = { start: now, total: 0, sessions: new Map() };
      this.windows.set(connection, window);
    }
    const mine = window.sessions.get(sid) ?? 0;
    if (window.total >= this.perConnection || mine >= this.perSession) return false;
    window.total++;
    window.sessions.set(sid, mine + 1);
    return true;
  }
}

/**
 * POST /api/telemetry: anonymous client events. Signed in or not makes no difference; the auth
 * header is never read. Always 204 for a well-formed batch (invalid events are dropped one by one).
 * The body is never logged. No CORS headers, and browsers' cross-site requests are refused, so
 * only Rok's own pages (the website and the Activity through Discord's proxy) can send.
 */
export function registerTelemetryRoutes(
  app: FastifyInstance,
  { telemetry }: Services,
  limiter: BatchLimiter = new BatchLimiter(systemTime),
): void {
  void app.register(async (scope) => {
    // Plain text too: navigator.sendBeacon can't send JSON without a CORS-unsafe content type.
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(['application/json', 'text/plain'], { parseAs: 'string' }, (_req, body, done) => done(null, body));

    scope.post('/api/telemetry', { bodyLimit: TELEMETRY_LIMITS.batchBytes }, async (req, reply) => {
      if (req.headers['sec-fetch-site'] === 'cross-site') {
        metrics.telemetryBatch('cross_site');
        return reply.status(403).send();
      }
      let json: unknown;
      try {
        json = JSON.parse(typeof req.body === 'string' ? req.body : '');
      } catch {
        json = null;
      }
      const batch = telemetryBatchSchema.safeParse(json);
      if (!batch.success) {
        metrics.telemetryBatch('malformed');
        return reply.status(400).send();
      }
      const first = batch.data.events[0];
      const sid = typeof first === 'object' && first !== null && 'sid' in first && typeof first.sid === 'string' ? first.sid : '';
      if (!limiter.allow(req.raw.socket, sid)) {
        metrics.telemetryBatch('rate_limited');
        return reply.status(429).send();
      }
      metrics.telemetryBatch('accepted');
      telemetry.ingest(batch.data.events);
      return reply.status(204).send();
    });
  });
}
