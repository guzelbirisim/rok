import { generateSQLiteDrizzleJson, generateSQLiteMigration } from 'drizzle-kit/api';
import { type Database, openDatabase } from './client';
import * as schema from './schema';

let statements: Promise<string[]> | null = null;

/** SQL that creates the current schema from scratch, computed once per test process. */
function schemaSql(): Promise<string[]> {
  statements ??= (async () => generateSQLiteMigration(await generateSQLiteDrizzleJson({}), await generateSQLiteDrizzleJson(schema)))();
  return statements;
}

/** In-memory database with the current schema; no migration files needed. */
export async function createTestDb(): Promise<Database> {
  const database = openDatabase(':memory:');
  for (const sql of await schemaSql()) database.sqlite.exec(sql);
  return database;
}
