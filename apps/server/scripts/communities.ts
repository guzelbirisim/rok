/**
 * Prints the Discord servers, group DMs and DMs Rok has been used in (`discord_communities`), most
 * recently seen first: id, kind, name and where it came from, members, language, first and last seen.
 * Read-only: opens the database without write access, so it is safe next to the running server.
 *
 *   DATA_DIR=/data node --import tsx apps/server/scripts/communities.ts
 *
 * DATA_DIR is the server's (default `data`, relative to apps/server). The output holds server and
 * group names: keep it out of tickets, chats and logs.
 */
import path from 'node:path';
import Sqlite from 'better-sqlite3';

interface Row {
  id: string;
  kind: string;
  name: string | null;
  name_source: string;
  member_count: number | null;
  locale: string | null;
  first_seen_at: number;
  last_seen_at: number;
  refreshed_at: number | null;
}

const file = path.resolve(import.meta.dirname, '..', process.env.DATA_DIR || 'data', 'chessdc.db');
const db = new Sqlite(file, { readonly: true, fileMustExist: true });
const hasTable = db.prepare("select 1 from sqlite_master where type = 'table' and name = 'discord_communities'").get();
if (!hasTable) {
  console.error('No discord_communities table yet: start the server once with this release.');
  process.exit(1);
}
const rows = db
  .prepare(
    `select id, kind, name, name_source, member_count, locale, first_seen_at, last_seen_at, refreshed_at
     from discord_communities order by last_seen_at desc`,
  )
  .all() as Row[];
db.close();

const day = (ms: number | null) => (ms === null ? '' : new Date(ms).toISOString().slice(0, 10));
const table = rows.map((r) => ({
  id: r.id,
  kind: r.kind,
  name: r.name ?? '',
  from: r.name_source,
  members: r.member_count ?? '',
  locale: r.locale ?? '',
  first: day(r.first_seen_at),
  last: day(r.last_seen_at),
  refreshed: day(r.refreshed_at),
}));
console.table(table);
const byKind = new Map<string, number>();
for (const r of rows) byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + 1);
console.log(`${rows.length} communities: ${[...byKind].map(([kind, n]) => `${n} ${kind}`).join(', ') || 'none'}`);
