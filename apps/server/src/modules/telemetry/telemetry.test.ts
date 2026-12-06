import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { type TelemetryEnvelope, type TelemetryEvent, telemetryEventSchema } from '@rok/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import {
  dailyAttempts,
  dailyGuildMembers,
  discordCommunities,
  gameParticipants,
  gameSessions,
  games,
  learnAttempts,
  puzzleSeen,
  users,
} from '../../db/schema';
import { createTestDb } from '../../db/testing';
import { Limits } from '../../platform/limits';
import { registry } from '../../platform/metrics';
import { FakeTime } from '../../sessions/testing';
import { createTestContext, type TestContext } from '../../testing';
import { computeDailyAggregates } from './aggregates';
import { registerTelemetryRoutes } from './routes';
import { TelemetryService } from './service';
import { RETENTION_MS, SqliteSink, StdoutSink, storedLines } from './sink';

const DAY = 24 * 3600 * 1000;

const envelope: TelemetryEnvelope = {
  t: 1_764_900_000_000,
  seq: 0,
  sid: 'abcdefghijklmnop1234',
  v: 'dev',
  surface: 'web',
  platform: 'firefox',
  layout: 'web',
  vw: 1280,
  vh: 720,
  lang: 'en',
  reducedMotion: false,
  launch: 'normal',
};
const questEnd = { ...envelope, name: 'quest_end', result: 'won', stars: 2, moves: 30 };
const tableOpened = { ...envelope, name: 'table', action: 'opened', mode: 'bughouse' };

async function metricValue(name: string, labels: Record<string, string> = {}): Promise<number> {
  const metric = registry.getSingleMetric(name);
  if (!metric) throw new Error(`No metric ${name}`);
  const { values } = await metric.get();
  return values
    .filter((v) => Object.entries(labels).every(([k, want]) => String(v.labels[k]) === want))
    .reduce((sum, v) => sum + v.value, 0);
}

function tempFile(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rok-telemetry-')), 'telemetry.db');
}

beforeEach(() => registry.resetMetrics());

describe('POST /api/telemetry', () => {
  let t: TestContext;
  let app: FastifyInstance;
  let sink: SqliteSink;
  let time: FakeTime;

  beforeEach(async () => {
    t = await createTestContext();
    time = new FakeTime();
    sink = new SqliteSink(':memory:', time);
    t.services.telemetry = new TelemetryService({ db: t.services.db, sink, time });
    app = await buildApp(t.services);
  });
  afterEach(async () => {
    await app.close();
    t.close();
  });

  const post = (payload: unknown, headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: '/api/telemetry',
      headers: { 'content-type': 'application/json', ...headers },
      payload: JSON.stringify(payload),
    });

  it('answers 204, keeps valid events and drops invalid ones one by one, counted by reason', async () => {
    const res = await post({
      events: [
        questEnd,
        tableOpened,
        { ...questEnd, userId: '123456789012345678' },
        { ...envelope, name: 'page_view' },
        { ...questEnd, stars: 7 },
      ],
    });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    time.advance(5_000);
    expect(sink.rows().map((r) => r.event.name)).toEqual(['quest_end', 'table']);
    expect(await metricValue('rok_client_events_total', { name: 'table', mode: 'bughouse', step: 'opened', surface: 'web' })).toBe(1);
    expect(await metricValue('rok_client_events_total', { name: 'quest_end', step: 'won' })).toBe(1);
    expect(await metricValue('rok_client_events_dropped_total', { reason: 'extra_field' })).toBe(1);
    expect(await metricValue('rok_client_events_dropped_total', { reason: 'unknown_event' })).toBe(1);
    expect(await metricValue('rok_client_events_dropped_total', { reason: 'invalid_value' })).toBe(1);
  });

  it('takes signed-in and anonymous requests alike, and sendBeacon text bodies', async () => {
    expect((await post({ events: [questEnd] }, { authorization: 'Bearer not-a-real-token' })).statusCode).toBe(204);
    expect((await post({ events: [questEnd] }, { 'content-type': 'text/plain;charset=UTF-8' })).statusCode).toBe(204);
  });

  it('refuses malformed, oversized and cross-site batches', async () => {
    expect((await post({ nope: true })).statusCode).toBe(400);
    expect((await post({ events: Array(51).fill(questEnd) })).statusCode).toBe(400);
    expect((await post({ events: [{ ...questEnd, pad: 'x'.repeat(33_000) }] })).statusCode).toBe(413);
    expect((await post({ events: [questEnd] }, { 'sec-fetch-site': 'cross-site' })).statusCode).toBe(403);
    expect(await metricValue('rok_telemetry_batches_total', { result: 'malformed' })).toBe(2);
    expect(await metricValue('rok_telemetry_batches_total', { result: 'cross_site' })).toBe(1);
    // No CORS: a preflight finds nothing.
    const preflight = await app.inject({ method: 'OPTIONS', url: '/api/telemetry', headers: { origin: 'https://evil.example' } });
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('telemetry route logging and rate limit', () => {
  let t: TestContext;
  let app: FastifyInstance;
  let logs: string;
  let time: FakeTime;

  beforeEach(async () => {
    t = await createTestContext();
    logs = '';
    const stream = new Writable({
      write(chunk, _enc, done) {
        logs += String(chunk);
        done();
      },
    });
    app = Fastify({ logger: { level: 'trace', stream } });
    time = new FakeTime();
    // One proxy in front, like the ingress: the client is the last address it added.
    t.services.env = { ...t.services.env, TRUST_PROXY_HOPS: 1 };
    registerTelemetryRoutes(app, t.services, new Limits(time));
    await app.listen({ host: '127.0.0.1', port: 0 });
  });
  afterEach(async () => {
    await app.close();
    t.close();
  });

  /** Posts over one kept-alive connection, like a browser tab (behind the proxy when `forwardedFor` is set). */
  function sender(forwardedFor?: string) {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const { port } = app.server.address() as { port: number };
    const headers = { 'content-type': 'application/json', ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}) };
    return {
      post(body: unknown): Promise<number> {
        const { promise, resolve, reject } = Promise.withResolvers<number>();
        const req = http.request({ agent, port, host: '127.0.0.1', method: 'POST', path: '/api/telemetry', headers }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode ?? 0));
        });
        req.on('error', reject);
        req.end(JSON.stringify(body));
        return promise;
      },
      close: () => agent.destroy(),
    };
  }

  it('never logs the body', async () => {
    const conn = sender();
    const marker = 'zzmarkerzz';
    expect(
      await conn.post({
        events: [
          { ...questEnd, sid: `${marker}abcdefgh` },
          { ...questEnd, secret: marker },
        ],
      }),
    ).toBe(204);
    expect(await conn.post({ events: [{ ...questEnd, secret: marker }], extra: marker })).toBe(400);
    conn.close();
    expect(logs).toContain('/api/telemetry');
    expect(logs).not.toContain(marker);
  });

  it('allows 20 batches a minute per session on one connection', async () => {
    const conn = sender();
    const batch = { events: [questEnd] };
    for (let i = 0; i < 20; i++) expect(await conn.post(batch)).toBe(204);
    expect(await conn.post(batch)).toBe(429);
    // Another launch behind the same connection (a proxy) has its own allowance.
    expect(await conn.post({ events: [{ ...questEnd, sid: 'anotherSession123' }] })).toBe(204);
    time.advance(60_000);
    expect(await conn.post(batch)).toBe(204);
    conn.close();
    expect(await metricValue('rok_telemetry_batches_total', { result: 'rate_limited' })).toBe(1);
  });

  it('counts by the address the proxy saw: new connections and made-up forwarded addresses don’t reset it', async () => {
    const batch = { events: [questEnd] };
    for (let i = 0; i < 20; i++) {
      const conn = sender(`10.0.0.${i}, 203.0.113.7`);
      expect(await conn.post(batch)).toBe(204);
      conn.close();
    }
    const again = sender('203.0.113.7');
    expect(await again.post(batch)).toBe(429);
    again.close();
    // Someone else behind the same proxy has their own allowance.
    const other = sender('198.51.100.1');
    expect(await other.post(batch)).toBe(204);
    other.close();
  });
});

describe('daily cap', () => {
  it('accepts at most the cap of events a UTC day, then drops them until the next day', async () => {
    const time = new FakeTime();
    const database = await createTestDb();
    const sink = new SqliteSink(':memory:', time);
    const telemetry = new TelemetryService({ db: database.db, sink, time, dailyCap: 2 });
    expect(telemetry.ingest([questEnd, tableOpened, questEnd])).toBe(2);
    expect(telemetry.ingest([questEnd])).toBe(0);
    expect(await metricValue('rok_client_events_dropped_total', { reason: 'daily_cap' })).toBe(2);
    time.advance(DAY);
    expect(telemetry.ingest([questEnd])).toBe(1);
    time.advance(5_000);
    expect(sink.rows()).toHaveLength(3);
    await telemetry.stop();
    database.sqlite.close();
  });
});

describe('SqliteSink', () => {
  it('writes in batches and the nightly job trims to 90 days', async () => {
    const file = tempFile();
    const time = new FakeTime();
    // 01:00 UTC, so the first nightly run is two hours away.
    time.t = Math.floor(time.t / DAY) * DAY + 3600_000;
    const database = await createTestDb();
    const sink = new SqliteSink(file, time);
    const telemetry = new TelemetryService({ db: database.db, sink, time });
    telemetry.start();

    telemetry.ingest([questEnd]);
    expect(sink.rows()).toEqual([]);
    time.advance(5_000);
    expect(sink.rows()).toHaveLength(1);

    time.advance(80 * DAY);
    telemetry.ingest([tableOpened]);
    time.advance(5_000);
    expect(sink.rows()).toHaveLength(2);

    // The first event turns 90 days old; the next 03:00 run deletes it.
    time.advance(RETENTION_MS - 80 * DAY + DAY);
    expect(sink.rows().map((r) => r.event.name)).toEqual(['table']);
    expect(await metricValue('rok_aggregates_timestamp_seconds')).toBeGreaterThan(0);

    await telemetry.stop();
    // Its own file and schema, never the main database.
    expect(database.sqlite.prepare("select name from sqlite_master where name = 'events'").get()).toBeUndefined();
    database.sqlite.close();
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });
});

describe('StdoutSink', () => {
  // Through the shared schema, as the service hands events to a sink.
  const events: TelemetryEvent[] = [questEnd, tableOpened].map((e) => telemetryEventSchema.parse(e));

  it('writes each event as its own telemetry line, stamped with the time the server got it', () => {
    const time = new FakeTime();
    const lines: string[] = [];
    const sink = new StdoutSink((line) => lines.push(line), time);

    sink.write(events);

    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line.endsWith('\n') && !line.slice(0, -1).includes('\n')).toBe(true);
    const parsed = lines.map((l) => JSON.parse(l));
    expect(parsed[0]).toEqual({ stream: 'telemetry', ts: new Date(time.now()).toISOString(), ...questEnd });
    expect(parsed[1]).toMatchObject({ stream: 'telemetry', name: 'table', action: 'opened' });
  });

  it('exports a SQLite store as the same lines, so a one-time move keeps the original times', async () => {
    const file = tempFile();
    const time = new FakeTime();
    const stored = new SqliteSink(file, time);
    stored.write(events);
    await stored.close();

    const live: string[] = [];
    new StdoutSink((line) => live.push(line), time).write(events);

    expect([...storedLines(file)]).toEqual(live);
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });
});

describe('daily aggregates', () => {
  it('counts active users, servers and other communities, games per mode, quest players and Learn completions', async () => {
    const database = await createTestDb();
    const { db } = database;
    const now = 1_765_000_000_000;
    const hoursAgo = (h: number) => now - h * 3600_000;

    db.insert(users)
      .values([
        { id: 'u1', username: 'a', displayName: 'A', avatarUrl: '', createdAt: hoursAgo(1000), updatedAt: hoursAgo(2) },
        { id: 'u2', username: 'b', displayName: 'B', avatarUrl: '', createdAt: hoursAgo(1000), updatedAt: hoursAgo(100) },
        { id: 'u3', username: 'c', displayName: 'C', avatarUrl: '', createdAt: hoursAgo(1000), updatedAt: hoursAgo(1000) },
      ])
      .run();
    const session = (id: string, mode: string, status: 'active' | 'finished' | 'aborted', guildId: string | null, startedH: number) => ({
      id,
      mode,
      status,
      guildId,
      origin: { kind: 'table' as const },
      config: {},
      seats: [],
      state: {},
      rev: 0,
      abandoned: [],
      rematch: { requestedBy: [], left: [], nextSessionId: null },
      gameIds: [],
      createdAt: hoursAgo(startedH),
      startedAt: hoursAgo(startedH),
      updatedAt: hoursAgo(startedH),
    });
    db.insert(gameSessions)
      .values([
        session('s1', 'standard', 'finished', 'g1', 3),
        session('s2', 'standard', 'active', 'g1', 1),
        session('s3', 'bughouse', 'finished', 'g2', 30),
        session('s4', 'vote', 'aborted', 'g3', 2),
      ])
      .run();
    const player = { kind: 'user', id: 'u2', name: 'B' } as never;
    db.insert(games)
      .values({
        id: 'gm1',
        mode: 'standard',
        origin: 'computer',
        white: player,
        black: player,
        initialFen: 'x',
        moves: '',
        termination: 'checkmate',
        ownerId: 'u2',
        createdAt: hoursAgo(5),
        endedAt: hoursAgo(5),
      })
      .run();
    db.insert(gameParticipants)
      .values({ gameId: 'gm1', userId: 'u2', endedAt: hoursAgo(5) })
      .run();
    const attempt = (userId: string, day: number, startedH: number) => ({
      userId,
      day,
      positionId: 'p',
      initialFen: 'x',
      color: 'white' as const,
      level: 1,
      moves: '',
      moveTimes: [],
      status: 'won' as const,
      playerMoves: 0,
      timeMs: 0,
      turnStartedAt: 0,
      losingTurns: 0,
      startedAt: hoursAgo(startedH),
    });
    db.insert(dailyAttempts)
      .values([attempt('u1', 1, 4), attempt('u3', 1, 6), attempt('u3', 0, 40)])
      .run();
    // Daily quest communities are servers or DM and group DM channels: `discord_communities` tells which.
    db.insert(dailyGuildMembers)
      .values([
        { guildId: 'g4', userId: 'u3', seenAt: hoursAgo(6) },
        { guildId: 'gdm1', userId: 'u3', seenAt: hoursAgo(6) },
        { guildId: 'old', userId: 'u3', seenAt: hoursAgo(6) },
      ])
      .run();
    db.insert(discordCommunities)
      .values([
        { id: 'g4', kind: 'guild', firstSeenAt: hoursAgo(6), lastSeenAt: hoursAgo(6) },
        { id: 'gdm1', kind: 'group_dm', firstSeenAt: hoursAgo(6), lastSeenAt: hoursAgo(6) },
      ])
      .run();
    db.insert(learnAttempts)
      .values([
        { userId: 'u1', item: 'school/pieces/rook', outcome: 'pass', at: hoursAgo(1) },
        { userId: 'u1', item: 'school/pieces/bishop', outcome: 'fail', at: hoursAgo(1) },
        { userId: 'u1', item: 'drill/rook-mate', outcome: 'pass', at: hoursAgo(1) },
        { userId: 'u1', item: 'opening/italian', outcome: 'pass', at: hoursAgo(50) },
      ])
      .run();
    db.insert(puzzleSeen)
      .values([
        { userId: 'u2', puzzleId: 'p1', outcome: 'solved', at: hoursAgo(3) },
        { userId: 'u2', puzzleId: 'p2', outcome: 'failed', at: hoursAgo(3) },
      ])
      .run();

    expect(computeDailyAggregates(db, now)).toEqual({
      // Day: u1 (sign-in), u2 (game), u3 (quest). Week: the same three.
      activeUsers: { day: 3, week: 3 },
      // Day: g1 (sessions), g3 (aborted still counts as activity), g4 (quest, a known server). Week adds g2.
      activeServers: { day: 3, week: 4 },
      // The group DM and the never classified `old` count as communities, not servers.
      activeCommunities: {
        day: { guild: 3, group_dm: 1, dm: 0, private: 0, unknown: 1 },
        week: { guild: 4, group_dm: 1, dm: 0, private: 0, unknown: 1 },
      },
      gamesByMode: { standard: 2, computer: 1 },
      questPlayers: 2,
      learnCompletions: { school: 1, skill: 0, drill: 1, opening: 0, puzzle: 1 },
    });

    const time = new FakeTime();
    time.t = now;
    new TelemetryService({ db, sink: { write() {}, close: async () => {} }, time }).runAggregates();
    expect(await metricValue('rok_active_users', { window: '1d' })).toBe(3);
    expect(await metricValue('rok_active_servers', { window: '7d' })).toBe(4);
    expect(await metricValue('rok_active_communities', { window: '1d', context: 'group_dm' })).toBe(1);
    expect(await metricValue('rok_games_started_1d', { mode: 'standard' })).toBe(2);
    expect(await metricValue('rok_quest_players_1d')).toBe(2);
    expect(await metricValue('rok_learn_completions_1d', { kind: 'puzzle' })).toBe(1);
    database.sqlite.close();
  });
});
