import fs from 'node:fs';
import path from 'node:path';
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from 'drizzle-kit/api';
import { expect, test } from 'vitest';
import { migrateDatabase, openDatabase } from './client';
import * as schema from './schema';

const MIGRATIONS = path.resolve(import.meta.dirname, '../../drizzle');

// Tests and the dev server build tables straight from schema.ts, so only this test notices
// a schema change that was never turned into a migration for production.
test('the generated migrations match schema.ts', async () => {
  const journal: { entries: { idx: number; tag: string }[] } = JSON.parse(
    fs.readFileSync(path.join(MIGRATIONS, 'meta/_journal.json'), 'utf8'),
  );
  const last = journal.entries.at(-1);
  if (!last) throw new Error('No migrations yet: run npm run db:generate -w @chessdc/server');
  const snapshotFile = path.join(MIGRATIONS, 'meta', `${String(last.idx).padStart(4, '0')}_snapshot.json`);
  const snapshot = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'));

  const pending = await generateSQLiteMigration(snapshot, await generateSQLiteDrizzleJson(schema));
  expect(pending, 'schema.ts changed without a migration: run npm run db:generate -w @chessdc/server').toEqual([]);
});

test('the migrations apply cleanly to an empty database', () => {
  const database = openDatabase(':memory:');
  migrateDatabase(database.db);
  const tables = database.sqlite.prepare("select name from sqlite_master where type = 'table'").pluck().all();
  expect(tables).toContain('game_sessions');
  database.sqlite.close();
});
