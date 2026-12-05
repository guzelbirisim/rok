import fs from 'node:fs';
import path from 'node:path';
import type { TelemetryEvent } from '@rok/shared';
import Sqlite from 'better-sqlite3';
import type { TimeSource } from '../../sessions/time';

/**
 * Where raw client events go (TELEMETRY_STORE). Events arrive validated, anonymous and flat
 * (plain JSON, the shape of `telemetryEventSchema`), so any store can take them as they are.
 * Shipped: `none`, `stdout` and `sqlite:<path>`. Another destination (an HTTP ingest, for example) implements
 * this interface, buffering `write` itself, and gets a `<kind>:<target>` value in env.ts and a branch
 * in `openSink`.
 */
export interface EventSink {
  /** Takes a batch of events; may buffer and write later. */
  write(events: readonly TelemetryEvent[]): void;
  /** Writes what is buffered, then releases the store. */
  close(): Promise<void>;
  /** Stores that keep their own events trim them nightly: deletes events received before `before` (ms). */
  trim?(before: number): number;
}

/** How long raw events are kept. */
export const RETENTION_MS = 90 * 24 * 3600 * 1000;

/** TELEMETRY_STORE=none: events only become metrics. */
const noSink: EventSink = {
  write() {},
  close: async () => {},
};

/** Opens the store named by TELEMETRY_STORE (`none`, `stdout` or `sqlite:<path>`, relative paths from `root`). */
export function openSink(store: string, root: string, time: TimeSource): EventSink {
  if (store === 'none') return noSink;
  if (store === 'stdout') return new StdoutSink((line) => process.stdout.write(line), time);
  if (store.startsWith('sqlite:')) return new SqliteSink(path.resolve(root, store.slice('sqlite:'.length)), time);
  throw new Error(`Unknown TELEMETRY_STORE: ${store}`);
}

/** One stored event as a JSON line: `stream` marks it for the log shipper, `ts` is when the server got it. */
export function eventLine(receivedAt: number, event: TelemetryEvent): string {
  return `${JSON.stringify({ stream: 'telemetry', ts: new Date(receivedAt).toISOString(), ...event })}\n`;
}

/** Every event of a TELEMETRY_STORE=sqlite file as the lines `StdoutSink` writes, oldest first (read-only). */
export function* storedLines(file: string): Generator<string> {
  const sqlite = new Sqlite(file, { readonly: true, fileMustExist: true });
  try {
    const rows = sqlite.prepare('select received_at as receivedAt, data from events order by id').iterate() as Iterable<{
      receivedAt: number;
      data: string;
    }>;
    for (const row of rows) yield eventLine(row.receivedAt, JSON.parse(row.data) as TelemetryEvent);
  } finally {
    sqlite.close();
  }
}

/**
 * TELEMETRY_STORE=stdout: every event as its own JSON line on standard output, next to the app's
 * logs. The log shipper routes lines with `"stream":"telemetry"` to their own store, which keeps them
 * for 90 days. One write per line keeps lines whole (they stay well under the pipe's atomic size).
 */
export class StdoutSink implements EventSink {
  private readonly out: (line: string) => unknown;
  private readonly time: TimeSource;

  constructor(out: (line: string) => unknown, time: TimeSource) {
    this.out = out;
    this.time = time;
  }

  write(events: readonly TelemetryEvent[]): void {
    const at = this.time.now();
    for (const event of events) this.out(eventLine(at, event));
  }

  async close(): Promise<void> {}
}

/** Buffered events are written at least this often. */
const FLUSH_MS = 5_000;
/** Or as soon as this many wait. */
const FLUSH_EVENTS = 500;

const SCHEMA = `
create table if not exists events (
  id integer primary key,
  received_at integer not null,
  name text not null,
  sid text not null,
  surface text not null,
  platform text not null,
  layout text not null,
  v text not null,
  data text not null
);
create index if not exists events_received_at on events (received_at);
create index if not exists events_name on events (name, received_at);
`;

/**
 * Raw events in their own SQLite file (e.g. /data/telemetry.db), never the main database, so its
 * size and trimming can't touch game data. `data` is the whole validated event as JSON.
 */
export class SqliteSink implements EventSink {
  private readonly sqlite: Sqlite.Database;
  private readonly insert: Sqlite.Statement;
  private readonly time: TimeSource;
  private readonly writeAll: (rows: readonly { at: number; event: TelemetryEvent }[]) => void;
  private buffer: { at: number; event: TelemetryEvent }[] = [];
  private timer: unknown = null;

  constructor(file: string, time: TimeSource) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.time = time;
    this.sqlite = new Sqlite(file);
    this.sqlite.pragma('journal_mode = WAL');
    this.sqlite.exec(SCHEMA);
    this.insert = this.sqlite.prepare(
      'insert into events (received_at, name, sid, surface, platform, layout, v, data) values (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.writeAll = this.sqlite.transaction((rows) => {
      for (const { at, event: e } of rows) this.insert.run(at, e.name, e.sid, e.surface, e.platform, e.layout, e.v, JSON.stringify(e));
    });
  }

  write(events: readonly TelemetryEvent[]): void {
    const at = this.time.now();
    for (const event of events) this.buffer.push({ at, event });
    if (this.buffer.length >= FLUSH_EVENTS) this.flush();
    else this.timer ??= this.time.setTimeout(() => this.flush(), FLUSH_MS);
  }

  /** Writes buffered events in one transaction. */
  flush(): void {
    if (this.timer !== null) this.time.clearTimeout(this.timer);
    this.timer = null;
    if (this.buffer.length === 0) return;
    const rows = this.buffer;
    this.buffer = [];
    this.writeAll(rows);
  }

  trim(before: number): number {
    this.flush();
    return this.sqlite.prepare('delete from events where received_at < ?').run(before).changes;
  }

  /** Stored events, oldest first (tests and local inspection). */
  rows(): { receivedAt: number; event: TelemetryEvent }[] {
    const rows = this.sqlite.prepare('select received_at as receivedAt, data from events order by id').all() as {
      receivedAt: number;
      data: string;
    }[];
    return rows.map((r) => ({ receivedAt: r.receivedAt, event: JSON.parse(r.data) as TelemetryEvent }));
  }

  async close(): Promise<void> {
    this.flush();
    this.sqlite.close();
  }
}
