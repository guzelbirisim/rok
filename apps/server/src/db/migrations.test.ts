import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from 'drizzle-kit/api';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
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
  if (!last) throw new Error('No migrations yet: run npm run db:generate -w @rok/server');
  const snapshotFile = path.join(MIGRATIONS, 'meta', `${String(last.idx).padStart(4, '0')}_snapshot.json`);
  const snapshot = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'));

  const pending = await generateSQLiteMigration(snapshot, await generateSQLiteDrizzleJson(schema));
  expect(pending, 'schema.ts changed without a migration: run npm run db:generate -w @rok/server').toEqual([]);
});

test('the migrations apply cleanly to an empty database', () => {
  const database = openDatabase(':memory:');
  migrateDatabase(database.db);
  const tables = database.sqlite.prepare("select name from sqlite_master where type = 'table'").pluck().all();
  expect(tables).toContain('game_sessions');
  database.sqlite.close();
});

test('ratings from before opponents were counted get their number of different opponents', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rok-migrations-'));
  const database = openDatabase(':memory:');
  try {
    // The release before: every migration up to 0017.
    fs.cpSync(MIGRATIONS, folder, { recursive: true });
    const journalFile = path.join(folder, 'meta/_journal.json');
    const journal: { entries: { idx: number }[] } = JSON.parse(fs.readFileSync(journalFile, 'utf8'));
    fs.writeFileSync(journalFile, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx <= 17) }));
    migrate(database.db, { migrationsFolder: folder });
    const change = database.sqlite.prepare(
      `insert into rating_changes (game_id, user_id, server_id, pool, rating_before, sd_before, rating_after, sd_after, at)
        values (?, ?, '', ?, 800, 350, 800, 350, 0)`,
    );
    for (const [game, other, pool] of [
      ['g1', 'b', 'blitz'],
      ['g2', 'b', 'blitz'],
      ['g3', 'c', 'blitz'],
      ['g4', 'd', 'rapid'],
    ] as const)
      for (const user of ['a', other]) change.run(game, user, pool);
    database.sqlite.exec(
      `insert into player_ratings (user_id, server_id, pool, rating, sd, wins, draws, losses, updated_at) values ('a', '', 'blitz', 800, 100, 3, 0, 0, 0)`,
    );
    migrateDatabase(database.db);
    expect(database.sqlite.prepare('select opponents from player_ratings').pluck().all()).toEqual([2]);
  } finally {
    database.sqlite.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('quests finished before accuracy counted keep their stars', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rok-migrations-'));
  const database = openDatabase(':memory:');
  try {
    // The release before: every migration up to 0014.
    fs.cpSync(MIGRATIONS, folder, { recursive: true });
    const journalFile = path.join(folder, 'meta/_journal.json');
    const journal: { entries: { idx: number }[] } = JSON.parse(fs.readFileSync(journalFile, 'utf8'));
    fs.writeFileSync(journalFile, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx <= 14) }));
    migrate(database.db, { migrationsFolder: folder });
    const insert = database.sqlite.prepare(
      `insert into daily_attempts (user_id, day, position_id, initial_fen, color, level, moves, move_times, status, player_moves,
        time_ms, turn_started_at, losing_turns, started_at, safety_net_used) values (?, 1, 'p', 'f', 'white', 1, '', '[]', ?, ?, 0, 0, 0, 0, ?)`,
    );
    const rows: [status: string, moves: number, helped: number, stars: number | null][] = [
      ['won', 25, 0, 3],
      ['won', 25, 1, 2],
      ['won', 40, 0, 2],
      ['won', 60, 1, 1],
      ['failed', 10, 0, 0],
      ['playing', 10, 1, null],
    ];
    for (const [i, [status, moves, helped]] of rows.entries()) insert.run(`u${i}`, status, moves, helped);
    migrateDatabase(database.db);
    const stars = database.sqlite.prepare('select stars from daily_attempts order by user_id').pluck().all();
    expect(stars).toEqual(rows.map((r) => r[3]));
  } finally {
    database.sqlite.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
