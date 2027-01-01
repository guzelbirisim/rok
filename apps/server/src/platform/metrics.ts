import { timingSafeEqual } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { performance } from 'node:perf_hooks';
import type { TelemetryEvent } from '@rok/shared';
import type Sqlite from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { Counter, collectDefaultMetrics, Gauge, Histogram, Registry } from 'prom-client';
import type { DailyCapName, QuotaName } from './limits';

/**
 * Prometheus metrics, served on their own port (METRICS_PORT) and never by the public app.
 * Labels are low-cardinality on purpose: route templates, procedure names, enum values. Never a raw
 * URL, an id or a name.
 */
export const registry = new Registry();
const registers = [registry];

/** The engine pool's load right now. */
export interface EngineStats {
  queued: number;
  busy: number;
  workers: number;
}

/** Numbers that live elsewhere and are read when Prometheus scrapes. */
export interface MetricSources {
  websockets(): number;
  /** The most bytes any one socket has queued but not yet sent. */
  websocketBufferedMax(): number;
  rooms(): number;
  /** People in the largest room. */
  largestRoom(): number;
  sessions(): readonly { mode: string; status: string }[];
  engine(): EngineStats | null;
  draining(): boolean;
  /** Discord communities Rok knows, by kind and where their name came from. */
  communities(): readonly { kind: string; nameSource: string; n: number }[];
  /** People with Rok open anywhere. */
  online(): number;
  /** People looking for an opponent. */
  searching(): number;
}
const sources: Partial<MetricSources> = {};

const SECONDS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

// ---------- HTTP and tRPC ----------

const httpDuration = new Histogram({
  name: 'rok_http_request_duration_seconds',
  help: 'HTTP requests by method, route template and status code',
  labelNames: ['method', 'route', 'status'],
  buckets: SECONDS,
  registers,
});
const trpcDuration = new Histogram({
  name: 'rok_trpc_duration_seconds',
  help: 'tRPC calls by procedure, type and result code (OK or the tRPC error code); subscriptions time their setup only',
  labelNames: ['procedure', 'type', 'code'],
  buckets: SECONDS,
  registers,
});
new Gauge({
  name: 'rok_websockets_open',
  help: 'Open WebSocket connections',
  registers,
  collect() {
    this.set(sources.websockets?.() ?? 0);
  },
});
new Gauge({
  name: 'rok_websocket_buffered_bytes_max',
  help: 'Most bytes one WebSocket has queued for a slow client (backpressure holds feeds above 256 kB)',
  registers,
  collect() {
    this.set(sources.websocketBufferedMax?.() ?? 0);
  },
});
const wsMessages = new Counter({
  name: 'rok_ws_messages_sent_total',
  help: 'Messages sent on WebSockets, by procedure (subscription data, results and errors)',
  labelNames: ['procedure'],
  registers,
});
const wsBytes = new Counter({
  name: 'rok_ws_bytes_sent_total',
  help: 'Bytes sent on WebSockets, by procedure',
  labelNames: ['procedure'],
  registers,
});
const feedBuild = new Histogram({
  name: 'rok_feed_build_seconds',
  help: 'Building one shared projection of a realtime feed (room snapshot, watch boards, tournament standings)',
  labelNames: ['feed'],
  buckets: [0.0005, 0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25],
  registers,
});

// ---------- live play ----------

new Gauge({
  name: 'rok_sessions_live',
  help: 'Live sessions (tables and games in memory) by mode and status',
  labelNames: ['mode', 'status'],
  registers,
  collect() {
    this.reset();
    const counts = new Map<string, { mode: string; status: string; n: number }>();
    for (const { mode, status } of sources.sessions?.() ?? []) {
      const key = `${mode}:${status}`;
      const entry = counts.get(key) ?? { mode, status, n: 0 };
      entry.n++;
      counts.set(key, entry);
    }
    for (const { mode, status, n } of counts.values()) this.set({ mode, status }, n);
  },
});
new Gauge({
  name: 'rok_rooms_open',
  help: 'Open rooms (Discord Activity instances and website rooms)',
  registers,
  collect() {
    this.set(sources.rooms?.() ?? 0);
  },
});
new Gauge({
  name: 'rok_room_members_max',
  help: 'People in the largest room',
  registers,
  collect() {
    this.set(sources.largestRoom?.() ?? 0);
  },
});
new Gauge({
  name: 'rok_draining',
  help: '1 while the server is drained for a deploy (POST /drain): running games go on, new ones are refused',
  registers,
  collect() {
    this.set(sources.draining?.() ? 1 : 0);
  },
});
new Gauge({
  name: 'rok_communities_known',
  help: 'Discord communities Rok has been used in, by context (guild, group_dm, dm, private: DM or group DM, unknown) and name source',
  labelNames: ['context', 'name_source'],
  registers,
  collect() {
    this.reset();
    for (const { kind, nameSource, n } of sources.communities?.() ?? []) this.set({ context: kind, name_source: nameSource }, n);
  },
});

new Gauge({
  name: 'rok_players_online',
  help: 'People with Rok open, in Discord or on the website',
  registers,
  collect() {
    this.set(sources.online?.() ?? 0);
  },
});
new Gauge({
  name: 'rok_matchmaking_searching',
  help: 'People looking for an opponent right now',
  registers,
  collect() {
    this.set(sources.searching?.() ?? 0);
  },
});
const matchmakingWait = new Histogram({
  name: 'rok_matchmaking_wait_seconds',
  help: 'How long searches for an opponent lasted, by how they ended (played: a game started)',
  labelNames: ['outcome'],
  buckets: [1, 5, 10, 20, 30, 60, 120, 300, 600],
  registers,
});
const matchmakingGames = new Counter({
  name: 'rok_matchmaking_games_total',
  help: 'Games from Find an opponent by ending (finished, abandoned, aborted)',
  labelNames: ['ending'],
  registers,
});

// ---------- engine ----------

const engineGauge = (name: string, help: string, pick: (s: EngineStats) => number) =>
  new Gauge({
    name,
    help,
    registers,
    collect() {
      const stats = sources.engine?.();
      this.set(stats ? pick(stats) : 0);
    },
  });
engineGauge('rok_engine_queue_length', 'Searches waiting for an engine', (s) => s.queued);
engineGauge('rok_engine_busy_workers', 'Engine threads running a search', (s) => s.busy);
engineGauge('rok_engine_workers', 'Engine threads started', (s) => s.workers);
const engineSearch = new Histogram({
  name: 'rok_engine_search_seconds',
  help: 'Engine search time, from the engine starting the search to its answer',
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 30],
  registers,
});
const engineWait = new Histogram({
  name: 'rok_engine_wait_seconds',
  help: 'Time a search waited in the queue for an engine',
  buckets: [0.001, 0.01, 0.1, 0.5, 1, 2, 5, 10, 30],
  registers,
});
const engineBusy = new Counter({ name: 'rok_engine_busy_total', help: 'Searches refused because the engine queue was full', registers });

// ---------- SQLite ----------

const sqliteQuery = new Histogram({
  name: 'rok_sqlite_query_seconds',
  help: 'Main database statement time by operation',
  labelNames: ['op'],
  buckets: [0.0001, 0.0005, 0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.5],
  registers,
});
const timedDatabases = new WeakSet<object>();
let statementsPatched = false;

// ---------- Discord ----------

const discordRequests = new Counter({
  name: 'rok_discord_requests_total',
  help: 'Discord API calls by route group, method and HTTP status',
  labelNames: ['route', 'method', 'status'],
  registers,
});
const discordRateLimited = new Counter({
  name: 'rok_discord_rate_limited_total',
  help: 'Discord API answers with 429 Too Many Requests, by route group',
  labelNames: ['route'],
  registers,
});
const rateLimited = new Counter({
  name: 'rok_rate_limited_total',
  help: 'Calls Rok refused for its own limits, by limit (quota names, sockets per user/address, feeds per socket)',
  labelNames: ['limit'],
  registers,
});
const interactions = new Counter({
  name: 'rok_discord_interactions_total',
  help: 'Discord interactions received, by type (invalid: bad signature)',
  labelNames: ['type'],
  registers,
});
const INTERACTION_TYPES: Record<number, string> = { 1: 'ping', 2: 'command', 3: 'component', 4: 'autocomplete', 5: 'modal' };
const dailyCards = new Counter({
  name: 'rok_daily_card_writes_total',
  help: 'Daily quest messages: play message posts and edits, daily reports (summary), by result',
  labelNames: ['action', 'result'],
  registers,
});

// ---------- client telemetry ----------

const clientEvents = new Counter({
  name: 'rok_client_events_total',
  help: 'Anonymous client events by name, surface, platform, layout, mode and step (the event’s action or outcome)',
  labelNames: ['name', 'surface', 'platform', 'layout', 'mode', 'step'],
  registers,
});
const clientDropped = new Counter({
  name: 'rok_client_events_dropped_total',
  help: 'Client events the server refused, by reason',
  labelNames: ['reason'],
  registers,
});
const telemetryBatches = new Counter({
  name: 'rok_telemetry_batches_total',
  help: 'POST /api/telemetry batches by result',
  labelNames: ['result'],
  registers,
});
const MS_BUCKETS = [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 5, 7.5, 10, 20, 30, 60];
const clientVitals = new Histogram({
  name: 'rok_client_web_vital_seconds',
  help: 'Web Vitals reported by clients (LCP, INP, FCP, TTFB), bucketed by the client',
  labelNames: ['metric', 'surface'],
  buckets: MS_BUCKETS,
  registers,
});
const clientCls = new Histogram({
  name: 'rok_client_cls',
  help: 'Cumulative Layout Shift reported by clients',
  labelNames: ['surface'],
  buckets: [0.01, 0.05, 0.1, 0.15, 0.25, 0.5, 1],
  registers,
});
const clientLaunch = new Histogram({
  name: 'rok_client_launch_seconds',
  help: 'App launch phases from navigation start (firstPaint, lcp, ttfb, sdkReady, auth, firstSnapshot)',
  labelNames: ['phase', 'surface'],
  buckets: MS_BUCKETS,
  registers,
});
const clientRtt = new Histogram({
  name: 'rok_client_rtt_seconds',
  help: 'Round trips measured by clients, one sample a minute',
  labelNames: ['surface'],
  buckets: [0.025, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1, 2, 5],
  registers,
});
const LAUNCH_PHASES = ['firstPaint', 'lcp', 'ttfb', 'sdkReady', 'auth', 'firstSnapshot'] as const;

// ---------- daily aggregates ----------

/** Counted once a day from the main database; numbers only. */
export interface DailyAggregates {
  /** Distinct users with any activity in the last day and week. */
  activeUsers: { day: number; week: number };
  /** Distinct active Discord servers (proven servers only) in the last day and week. */
  activeServers: { day: number; week: number };
  /** Distinct active Discord communities by context (guild, group_dm, dm, private, unknown), last day and week. */
  activeCommunities: { day: Record<string, number>; week: Record<string, number> };
  /** Games started in the last day, by mode. */
  gamesByMode: Record<string, number>;
  /** Distinct Daily quest players in the last day. */
  questPlayers: number;
  /** Passed Learn items (school, skill, drill, opening) and solved puzzles in the last day. */
  learnCompletions: Record<string, number>;
}
const activeUsers = new Gauge({
  name: 'rok_active_users',
  help: 'Distinct active users (DAU: window=1d, WAU: 7d)',
  labelNames: ['window'],
  registers,
});
const activeServers = new Gauge({ name: 'rok_active_servers', help: 'Distinct active Discord servers', labelNames: ['window'], registers });
const activeCommunities = new Gauge({
  name: 'rok_active_communities',
  help: 'Distinct active Discord communities by window and context (guild, group_dm, dm, private: DM or group DM, unknown)',
  labelNames: ['window', 'context'],
  registers,
});
const dailyGames = new Gauge({
  name: 'rok_games_started_1d',
  help: 'Games started in the last day, by mode',
  labelNames: ['mode'],
  registers,
});
const questPlayers = new Gauge({ name: 'rok_quest_players_1d', help: 'Distinct Daily quest players in the last day', registers });
const learnCompletions = new Gauge({
  name: 'rok_learn_completions_1d',
  help: 'Learn completions in the last day, by kind',
  labelNames: ['kind'],
  registers,
});
const aggregatedAt = new Gauge({
  name: 'rok_aggregates_timestamp_seconds',
  help: 'When the daily aggregates were last counted',
  registers,
});

/** Every recording call the app makes. Each hook in the app is one line calling one of these. */
export const metrics = {
  /** Plugs in the numbers read at scrape time (the last registration wins; tests build many services). */
  watch(more: Partial<MetricSources>): void {
    Object.assign(sources, more);
  },

  matchmakingSearch(outcome: string, waitMs: number): void {
    matchmakingWait.observe({ outcome }, waitMs / 1000);
  },
  matchmakingGame(ending: string): void {
    matchmakingGames.inc({ ending });
  },

  /** One message sent on a WebSocket, labelled by the procedure it answers ('other' for pings and unknown ids). */
  wsSent(procedure: string, bytes: number): void {
    wsMessages.inc({ procedure });
    wsBytes.inc({ procedure }, bytes);
  },

  /** Times one shared feed projection; call the returned function when it's built. */
  feedBuild: (feed: 'room' | 'boards' | 'tournament' | 'people') => feedBuild.startTimer({ feed }),

  /** Times every HTTP request by its route template (`/api/trpc/:path`), not its URL. WebSocket upgrades are skipped. */
  instrumentHttp(app: FastifyInstance): void {
    app.addHook('onResponse', async (req, reply) => {
      // From the header, not `req.ws`: that type only exists where @fastify/websocket's augmentation is
      // loaded, and the web app typechecks this file through the router types.
      if (req.headers.upgrade?.toLowerCase() === 'websocket') return;
      const route = req.routeOptions.url ?? (req.url.startsWith('/api/') ? 'unmatched' : 'static');
      httpDuration.observe({ method: req.method, route, status: reply.statusCode }, reply.elapsedTime / 1000);
    });
  },

  trpc(procedure: string, type: string, code: string, seconds: number): void {
    trpcDuration.observe({ procedure, type, code }, seconds);
  },

  /** Ends with the search; call when an engine starts it. */
  engineSearch: () => engineSearch.startTimer(),
  engineWait(ms: number): void {
    engineWait.observe(ms / 1000);
  },
  engineBusy(): void {
    engineBusy.inc();
  },

  /**
   * Times statements on this database. better-sqlite3 has no hook, so the shared Statement
   * prototype is wrapped once; statements of other databases (the telemetry store) pass straight through.
   */
  instrumentSqlite(sqlite: Sqlite.Database): void {
    timedDatabases.add(sqlite);
    if (statementsPatched) return;
    statementsPatched = true;
    const proto = Object.getPrototypeOf(sqlite.prepare('select 1')) as Record<'run' | 'get' | 'all', (...args: unknown[]) => unknown>;
    for (const op of ['run', 'get', 'all'] as const) {
      const original = proto[op];
      proto[op] = function (this: Sqlite.Statement, ...args: unknown[]) {
        if (!timedDatabases.has(this.database)) return original.apply(this, args);
        const start = performance.now();
        try {
          return original.apply(this, args);
        } finally {
          sqliteQuery.observe({ op }, (performance.now() - start) / 1000);
        }
      };
    }
  },

  discordCall(method: string, path: string, status: number): void {
    const route = discordRoute(path);
    discordRequests.inc({ route, method, status });
    if (status === 429) discordRateLimited.inc({ route });
  },
  /** One call refused by Rok's own limits (platform/limits.ts); `limit` is a fixed name, never a key. */
  rateLimited(limit: QuotaName | DailyCapName | 'socketsPerUser' | 'socketsPerAddress' | 'feedsPerSocket'): void {
    rateLimited.inc({ limit });
  },
  interaction(type: number | 'invalid'): void {
    interactions.inc({ type: typeof type === 'number' ? (INTERACTION_TYPES[type] ?? 'other') : type });
  },
  dailyCard(action: 'post' | 'edit' | 'summary', result: 'ok' | 'missing' | 'forbidden' | 'error'): void {
    dailyCards.inc({ action, result });
  },

  /** Counts one validated client event; only enum values become labels. */
  clientEvent(event: TelemetryEvent): void {
    const { surface } = event;
    const mode = 'mode' in event ? (event.mode ?? '') : event.name === 'chaos' ? event.format : '';
    clientEvents.inc({ name: event.name, surface, platform: event.platform, layout: event.layout, mode, step: stepOf(event) });
    if (event.name === 'vital') {
      if (event.metric === 'CLS') clientCls.observe({ surface }, event.value);
      else clientVitals.observe({ metric: event.metric, surface }, event.value / 1000);
    } else if (event.name === 'app_launch') {
      for (const phase of LAUNCH_PHASES) {
        const ms = event[phase];
        if (ms !== undefined) clientLaunch.observe({ phase, surface }, ms / 1000);
      }
    } else if (event.name === 'rtt_sample') clientRtt.observe({ surface }, event.rtt / 1000);
  },
  clientDropped(reason: string): void {
    clientDropped.inc({ reason });
  },
  telemetryBatch(result: 'accepted' | 'malformed' | 'rate_limited' | 'cross_site'): void {
    telemetryBatches.inc({ result });
  },

  setDailyAggregates(a: DailyAggregates, at: number): void {
    activeUsers.set({ window: '1d' }, a.activeUsers.day);
    activeUsers.set({ window: '7d' }, a.activeUsers.week);
    activeServers.set({ window: '1d' }, a.activeServers.day);
    activeServers.set({ window: '7d' }, a.activeServers.week);
    activeCommunities.reset();
    for (const [window, counts] of [['1d', a.activeCommunities.day] as const, ['7d', a.activeCommunities.week] as const]) {
      for (const [context, n] of Object.entries(counts)) activeCommunities.set({ window, context }, n);
    }
    dailyGames.reset();
    for (const [mode, n] of Object.entries(a.gamesByMode)) dailyGames.set({ mode }, n);
    questPlayers.set(a.questPlayers);
    learnCompletions.reset();
    for (const [kind, n] of Object.entries(a.learnCompletions)) learnCompletions.set({ kind }, n);
    aggregatedAt.set(at / 1000);
  },
};

/** The funnel step of an event: its action, state, choice, role, outcome or result, if it has one. */
function stepOf(event: TelemetryEvent): string {
  for (const key of ['action', 'state', 'choice', 'role', 'outcome', 'result'] as const) {
    if (key in event) {
      const value = (event as Partial<Record<typeof key, unknown>>)[key];
      if (typeof value === 'string') return value;
    }
  }
  return '';
}

/**
 * A Discord API path as a route group: ids, tokens and anything else variable become `:id`
 * (`/channels/:id/messages/:id`), so labels never carry them.
 */
export function discordRoute(path: string): string {
  const segments = path.split('?')[0]!.split('/');
  return segments.map((s) => (/\d/.test(s) || s.length > 24 ? ':id' : s)).join('/');
}

/** A POST route on the metrics port (`/drain`, see platform/deploy.ts): query and raw body in, status and JSON out. */
export type PostHandler = (query: URLSearchParams, body: string) => { status: number; body: unknown };

/** Bodies of these POSTs are tiny; anything bigger is refused. */
const MAX_POST_BODY = 1024;

export interface MetricsServerOptions {
  /** Interface to bind; every one by default (inside the pod Prometheus scrapes it). */
  host?: string;
  /** Set: every POST needs `Authorization: Bearer <postToken>`, so other pods can't drain or stop the server. */
  postToken?: string;
}

/** Constant-time check of a request's bearer token. */
function bearerMatches(header: string | undefined, token: string): boolean {
  const given = Buffer.from(header?.startsWith('Bearer ') ? header.slice(7) : '');
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

let defaultMetricsOn = false;

/**
 * Serves /metrics on its own port (the Service exposes only the app port publicly), plus `posts`
 * (POST /drain for deploys), guarded by `postToken` when set. Starts the default process metrics too.
 */
export async function startMetricsServer(
  port: number,
  posts: Record<string, PostHandler> = {},
  { host = '0.0.0.0', postToken }: MetricsServerOptions = {},
): Promise<Server> {
  if (!defaultMetricsOn) collectDefaultMetrics({ register: registry });
  defaultMetricsOn = true;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://metrics');
    const post = req.method === 'POST' && Object.hasOwn(posts, url.pathname) ? posts[url.pathname] : undefined;
    if (post && postToken && !bearerMatches(req.headers.authorization, postToken)) {
      res.writeHead(401).end();
      return;
    }
    if (post) {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk: string) => {
        body += chunk;
        if (body.length > MAX_POST_BODY) req.destroy();
      });
      req.on('end', () => {
        const out = post(url.searchParams, body);
        res.writeHead(out.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(out.body));
      });
      return;
    }
    if (req.method !== 'GET' || url.pathname !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    registry.metrics().then(
      (body) => res.writeHead(200, { 'Content-Type': registry.contentType }).end(body),
      () => res.writeHead(500).end(),
    );
  });
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  server.once('error', reject);
  server.listen(port, host, () => resolve());
  await promise;
  // Never keeps the process alive on its own.
  server.unref();
  return server;
}
