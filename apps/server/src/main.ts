import path from 'node:path';
import { buildApp } from './app';
import { type Database, migrateDatabase, openDatabase } from './db/client';
import { loadEnv, SERVER_ROOT } from './env';
import { closeErrorTracking, initErrorTracking } from './platform/errors';
import { metrics, startMetricsServer } from './platform/metrics';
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

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    // First, so failures of things shutting down aren't reported.
    await closeErrorTracking();
    await app.close();
    database.sqlite.close();
    process.exit(0);
  });
}

await app.listen({ host: env.HOST, port: env.PORT });
if (env.METRICS_PORT) await startMetricsServer(env.METRICS_PORT);
// Daily aggregates now and every night, with the raw event store's 90-day trim.
services.telemetry.start();
