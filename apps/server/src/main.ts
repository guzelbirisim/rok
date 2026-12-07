import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildApp } from './app';
import { type Database, migrateDatabase, openDatabase } from './db/client';
import { loadEnv, SERVER_ROOT } from './env';
import { handleDrainRequest, UPDATING_FLUSH_MS } from './platform/deploy';
import { closeErrorTracking, initErrorTracking } from './platform/errors';
import { metrics, type PostHandler, startMetricsServer } from './platform/metrics';
import { createServices } from './services';

const env = loadEnv();
initErrorTracking(env);
const dbFile = path.resolve(SERVER_ROOT, env.DATA_DIR, 'chessdc.db');

async function openAppDatabase(): Promise<Database> {
  // Development follows schema.ts directly; everywhere else runs the generated migrations.
  // Dynamic import: dev-sync needs drizzle-kit, a dev dependency that production installs lack.
  if (env.NODE_ENV === 'development') return (await import('./db/dev-sync')).openDevDatabase(dbFile);
  const database = openDatabase(dbFile);
  migrateDatabase(database.db);
  return database;
}

const database = await openAppDatabase();
metrics.instrumentSqlite(database.sqlite);
const services = createServices(env, database);
const app = await buildApp(services);
// Rows for communities already in the database (before the daily aggregates read them), then background
// lookups of servers never looked up.
services.communities.start();

/** Kubernetes kills the pod 30 s after SIGTERM; leave well before, whatever hangs. */
const SHUTDOWN_DEADLINE_MS = 20_000;

let shuttingDown = false;

/** The one graceful stop: SIGTERM in production, SIGINT locally, POST /shutdown in development. */
async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  setTimeout(() => process.exit(1), SHUTDOWN_DEADLINE_MS).unref();
  // Every open page shows "Rok is updating" instead of "Reconnecting"; the message needs a
  // moment to leave before the sockets close. Error tracking closes meanwhile, first, so failures
  // of things shutting down aren't reported.
  services.deploy.markUpdating();
  await Promise.all([closeErrorTracking(), sleep(UPDATING_FLUSH_MS)]);
  // Closes the sockets, then the services: live games are checkpointed, so the next start resumes
  // them without charging the downtime to anyone's clock.
  await app.close();
  database.sqlite.close();
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, shutdown);

await app.listen({ host: env.HOST, port: env.PORT });
if (env.METRICS_PORT) {
  const activeGames = () => services.sessions.liveSessions().filter((s) => s.status === 'active').length;
  const posts: Record<string, PostHandler> = {
    '/drain': (query, body) => handleDrainRequest(services.deploy, activeGames, query, body),
    // Windows can't deliver SIGTERM to a process, so development gets the same stop over HTTP.
    ...(env.NODE_ENV === 'development' && {
      '/shutdown': () => {
        void shutdown();
        return { status: 202, body: { stopping: true } };
      },
    }),
  };
  await startMetricsServer(env.METRICS_PORT, posts, { host: env.METRICS_HOST, postToken: env.DRAIN_TOKEN || undefined });
}
// Daily aggregates now and every night, with the raw event store's 90-day trim.
services.telemetry.start();
// After the migrations and the listen, in the background: a slow Discord never holds up the start.
void services.announcements.announce();
