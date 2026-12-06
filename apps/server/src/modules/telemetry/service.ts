import { type TelemetryEvent, telemetryEventSchema } from '@rok/shared';
import type { Db } from '../../db/client';
import { captureError } from '../../platform/errors';
import { metrics } from '../../platform/metrics';
import type { TimeSource } from '../../sessions/time';
import { computeDailyAggregates } from './aggregates';
import { type EventSink, RETENTION_MS } from './sink';

const DAY_MS = 24 * 3600 * 1000;
/** The nightly job (aggregates, then the 90-day trim) runs at this UTC hour, when hardly anyone plays. */
const NIGHTLY_UTC_HOUR = 3;
/**
 * Events accepted per UTC day, so a flood can't grow the raw store (or the log shipper's) without end.
 * A busy day of thousands of players stays well under it.
 */
export const DAILY_EVENT_CAP = 200_000;

export interface TelemetryServiceDeps {
  db: Db;
  sink: EventSink;
  time: TimeSource;
  /** Default DAILY_EVENT_CAP. */
  dailyCap?: number;
}

/**
 * Anonymous client telemetry and the daily aggregates. Events are checked one by one against the
 * shared allowlist; the valid ones become metrics and go to the raw event sink, the rest are
 * dropped and counted by reason. Past the day's cap every event is dropped (`daily_cap`).
 */
export class TelemetryService {
  private readonly db: Db;
  private readonly sink: EventSink;
  private readonly time: TimeSource;
  private readonly dailyCap: number;
  private timer: unknown = null;
  /** The UTC day being counted and the events accepted in it. */
  private day = -1;
  private acceptedToday = 0;

  constructor(deps: TelemetryServiceDeps) {
    this.db = deps.db;
    this.sink = deps.sink;
    this.time = deps.time;
    this.dailyCap = deps.dailyCap ?? DAILY_EVENT_CAP;
  }

  /** Validates, counts and stores a batch's events; returns how many were kept. */
  ingest(events: readonly unknown[]): number {
    const day = Math.floor(this.time.now() / DAY_MS);
    if (day !== this.day) {
      this.day = day;
      this.acceptedToday = 0;
    }
    const valid: TelemetryEvent[] = [];
    for (const raw of events) {
      if (this.acceptedToday >= this.dailyCap) {
        metrics.clientDropped('daily_cap');
        continue;
      }
      const parsed = telemetryEventSchema.safeParse(raw);
      if (!parsed.success) {
        metrics.clientDropped(dropReason(parsed.error.issues[0]?.code));
        continue;
      }
      metrics.clientEvent(parsed.data);
      valid.push(parsed.data);
      this.acceptedToday += 1;
    }
    if (valid.length > 0) this.sink.write(valid);
    return valid.length;
  }

  /** Counts the daily aggregates now and publishes them as gauges. */
  runAggregates(): void {
    const now = this.time.now();
    metrics.setDailyAggregates(computeDailyAggregates(this.db, now), now);
  }

  /** Counts aggregates now, then every night: aggregates again and the raw events trimmed to 90 days. */
  start(): void {
    this.runAggregates();
    this.scheduleNightly();
  }

  async stop(): Promise<void> {
    this.time.clearTimeout(this.timer);
    this.timer = null;
    await this.sink.close();
  }

  private scheduleNightly(): void {
    const now = this.time.now();
    const today = Math.floor(now / DAY_MS) * DAY_MS + NIGHTLY_UTC_HOUR * 3600 * 1000;
    const next = today > now ? today : today + DAY_MS;
    this.timer = this.time.setTimeout(() => this.nightly(), next - now);
  }

  /** Aggregates, then the 90-day trim of the raw events. */
  private nightly(): void {
    try {
      this.runAggregates();
      this.sink.trim?.(this.time.now() - RETENTION_MS);
    } catch (err) {
      console.warn('Nightly telemetry job failed:', err instanceof Error ? err.message : err);
      captureError(err, { job: 'telemetry-nightly' });
    }
    this.scheduleNightly();
  }
}

/** Drop reasons as metric labels: an unknown event name, a field outside the allowlist, or a bad value. */
function dropReason(code: string | undefined): string {
  if (code === 'invalid_union') return 'unknown_event';
  if (code === 'unrecognized_keys') return 'extra_field';
  return 'invalid_value';
}
