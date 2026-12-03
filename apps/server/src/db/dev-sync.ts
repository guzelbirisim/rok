import fs from 'node:fs';
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from 'drizzle-kit/api';
import { type Database, openDatabase } from './client';
import * as schema from './schema';

type Snapshot = Awaited<ReturnType<typeof generateSQLiteDrizzleJson>>;

function removeDatabase(file: string): void {
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
}

/**
 * Development only: brings the local database in line with the current Drizzle schema on every
 * start, like `drizzle-kit push`, so several people (and agents) can change tables without
 * generating migration files. The last applied schema is kept next to the database. If a change
 * can't be applied to existing rows, the dev database is recreated empty. Production always uses
 * the generated migrations in apps/server/drizzle.
 */
export async function openDevDatabase(file: string): Promise<Database> {
  const snapshotFile = `${file}.schema.json`;
  const current = await generateSQLiteDrizzleJson(schema);
  const empty = await generateSQLiteDrizzleJson({});

  // A database without a snapshot was made some other way (e.g. by migrations): start fresh.
  if (!fs.existsSync(snapshotFile)) removeDatabase(file);
  const previous: Snapshot = fs.existsSync(snapshotFile) ? JSON.parse(fs.readFileSync(snapshotFile, 'utf8')) : empty;

  let database = openDatabase(file);
  try {
    for (const sql of await generateSQLiteMigration(previous, current)) database.sqlite.exec(sql);
  } catch (err) {
    console.warn('Dev schema change could not be applied to existing data; recreating the dev database.', err);
    database.sqlite.close();
    removeDatabase(file);
    database = openDatabase(file);
    for (const sql of await generateSQLiteMigration(empty, current)) database.sqlite.exec(sql);
  }
  fs.writeFileSync(snapshotFile, JSON.stringify(current));
  return database;
}
