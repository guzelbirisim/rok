import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { createTestDb } from '../db/testing';
import { createTestContext, type TestContext } from '../testing';
import { discordRoute, metrics, registry, startMetricsServer } from './metrics';

let t: TestContext;
let app: FastifyInstance;
let privateKey: KeyObject;

beforeEach(async () => {
  registry.resetMetrics();
  t = await createTestContext();
  const pair = generateKeyPairSync('ed25519');
  privateKey = pair.privateKey;
  const publicKeyHex = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
  app = await buildApp({ ...t.services, env: { ...t.services.env, DISCORD_PUBLIC_KEY: publicKeyHex } });
});

afterEach(async () => {
  await app.close();
  t.close();
});

let interactionId = 1;

function interaction(body: object) {
  const raw = JSON.stringify({ id: String(interactionId++), ...body });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = sign(null, Buffer.from(timestamp + raw), privateKey).toString('hex');
  return app.inject({
    method: 'POST',
    url: '/api/discord/interactions',
    headers: { 'content-type': 'application/json', 'x-signature-timestamp': timestamp, 'x-signature-ed25519': signature },
    payload: raw,
  });
}

describe('metrics registry', () => {
  it('records simulated traffic with low-cardinality labels only', async () => {
    await app.inject({ method: 'GET', url: '/api/health?token=secret-query' });
    await app.inject({ method: 'GET', url: '/api/trpc/daily.today' });
    await app.inject({ method: 'POST', url: '/api/trpc/daily.start', headers: { 'content-type': 'application/json' }, payload: '{}' });
    await app.inject({ method: 'GET', url: '/api/nothing-here/1234567890' });
    await interaction({ type: 1 });
    await interaction({ type: 3, data: { custom_id: 'nope' } });

    metrics.discordCall('GET', '/applications/100/activity-instances/i-1384-gc-99?with=1', 200);
    metrics.discordCall('PATCH', '/channels/123456789012345678/messages/223456789012345678', 429);
    metrics.discordCall('POST', '/webhooks/1/aBcDeFgHiJkLmNoPqRsTuVwXyZ', 204);
    metrics.dailyCard('post', 'ok');
    metrics.dailyCard('edit', 'forbidden');
    metrics.engineBusy();
    metrics.engineWait(250);
    metrics.watch({
      sessions: () => [
        { mode: 'standard', status: 'active' },
        { mode: 'standard', status: 'active' },
        { mode: 'vote', status: 'waiting' },
      ],
      engine: () => ({ queued: 3, busy: 2, workers: 2 }),
    });

    const text = await registry.metrics();
    expect(text).toContain('rok_http_request_duration_seconds_count{method="GET",route="/api/health",status="200"} 1');
    expect(text).toContain('rok_http_request_duration_seconds_count{method="GET",route="/api/trpc/:path",status="200"} 1');
    expect(text).toContain('route="unmatched",status="404"} 1');
    expect(text).toContain('rok_trpc_duration_seconds_count{procedure="daily.today",type="query",code="OK"} 1');
    expect(text).toContain('rok_trpc_duration_seconds_count{procedure="daily.start",type="mutation",code="UNAUTHORIZED"} 1');
    expect(text).toContain('rok_discord_interactions_total{type="ping"} 1');
    expect(text).toContain('rok_discord_interactions_total{type="component"} 1');
    expect(text).toContain('rok_discord_requests_total{route="/applications/:id/activity-instances/:id",method="GET",status="200"} 1');
    expect(text).toContain('rok_discord_rate_limited_total{route="/channels/:id/messages/:id"} 1');
    expect(text).toContain('rok_daily_card_writes_total{action="edit",result="forbidden"} 1');
    expect(text).toContain('rok_sessions_live{mode="standard",status="active"} 2');
    expect(text).toContain('rok_sessions_live{mode="vote",status="waiting"} 1');
    expect(text).toContain('rok_rooms_open 0');
    expect(text).toContain('rok_websockets_open 0');
    expect(text).toContain('rok_engine_queue_length 3');
    expect(text).toContain('rok_engine_busy_workers 2');
    expect(text).toContain('rok_engine_busy_total 1');
    expect(text).toContain('rok_engine_wait_seconds_count 1');
    // Raw URLs, query strings, ids and tokens never become labels.
    for (const leak of ['secret-query', '1234567890', '123456789012345678', 'i-1384', 'aBcDeFgH']) expect(text).not.toContain(leak);
  });

  it('times statements of the instrumented database only', async () => {
    const main = await createTestDb();
    const other = await createTestDb();
    metrics.instrumentSqlite(main.sqlite);
    main.sqlite.prepare('select 1').get();
    main.sqlite.prepare('select 1').all();
    other.sqlite.prepare('select 1').get();
    const text = await registry.metrics();
    expect(text).toContain('rok_sqlite_query_seconds_count{op="get"} 1');
    expect(text).toContain('rok_sqlite_query_seconds_count{op="all"} 1');
    main.sqlite.close();
    other.sqlite.close();
  });

  it('serves /metrics on its own port with process metrics', async () => {
    const server = await startMetricsServer(0);
    const { port } = server.address() as { port: number };
    const res = await fetch(`http://127.0.0.1:${port}/metrics`);
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).toContain('nodejs_eventloop_lag_seconds');
    expect(body).toContain('process_resident_memory_bytes');
    expect((await fetch(`http://127.0.0.1:${port}/other`)).status).toBe(404);
    server.close();
  });

  it('refuses POSTs without the bearer token when one is set, and binds the given host', async () => {
    let calls = 0;
    const posts = { '/drain': () => ({ status: 200, body: { calls: ++calls } }) };
    const server = await startMetricsServer(0, posts, { host: '127.0.0.1', postToken: 'drain-secret' });
    const { address, port } = server.address() as { address: string; port: number };
    expect(address).toBe('127.0.0.1');
    const drain = (authorization?: string) =>
      fetch(`http://127.0.0.1:${port}/drain`, { method: 'POST', headers: authorization ? { authorization } : {} });
    expect((await drain()).status).toBe(401);
    expect((await drain('Bearer wrong')).status).toBe(401);
    expect((await drain('drain-secret')).status).toBe(401);
    expect((await drain('Bearer drain-secret')).status).toBe(200);
    expect(calls).toBe(1);
    server.close();
  });
});

describe('discordRoute', () => {
  it('turns ids and tokens into :id', () => {
    expect(discordRoute('/users/@me')).toBe('/users/@me');
    expect(discordRoute('/channels/1/messages')).toBe('/channels/:id/messages');
    expect(discordRoute('/interactions/123/averyveryverylongtokenwithoutdigits/callback')).toBe('/interactions/:id/:id/callback');
  });
});
