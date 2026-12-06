import { TELEMETRY_LIMITS, telemetryBatchSchema } from '@rok/shared';
import type { FastifyInstance } from 'fastify';
import { clientIp, type Limits } from '../../platform/limits';
import { metrics } from '../../platform/metrics';
import type { Services } from '../../services';

/**
 * POST /api/telemetry: anonymous client events. Signed in or not makes no difference; the auth
 * header is never read. Always 204 for a well-formed batch (invalid events are dropped one by one).
 * The body is never logged. No CORS headers, and browsers' cross-site requests are refused, so
 * only Rok's own pages (the website and the Activity through Discord's proxy) can send.
 * Batches are limited per client address (`telemetryAddress`), and per launch (session id) at that address
 * (`telemetrySession`), since a proxy like Discord's carries many players on one address.
 */
export function registerTelemetryRoutes(app: FastifyInstance, services: Services, limits: Limits = services.limits): void {
  const { telemetry, env } = services;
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
      const ip = clientIp(req.raw, env.TRUST_PROXY_HOPS);
      if (!limits.take('telemetryAddress', ip) || !limits.take('telemetrySession', `${ip} ${sid}`)) {
        metrics.telemetryBatch('rate_limited');
        return reply.status(429).send();
      }
      metrics.telemetryBatch('accepted');
      telemetry.ingest(batch.data.events);
      return reply.status(204).send();
    });
  });
}
