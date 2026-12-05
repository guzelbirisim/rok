import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueue, FLUSH_MS, MAX_BATCH_BYTES, MAX_BATCH_EVENTS, MAX_QUEUE } from './queue';

interface Ev {
  n: number;
  pad?: string;
}

function setup() {
  const sent: { events: Ev[]; hidden: boolean; body: string }[] = [];
  let online = true;
  const queue = createQueue<Ev>({
    send: (body, hidden) => sent.push({ events: JSON.parse(body).events, hidden, body }),
    serialize: (events) => JSON.stringify({ events }),
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (t) => clearTimeout(t as number),
    canSend: () => online,
  });
  return { queue, sent, setOnline: (on: boolean) => (online = on) };
}

const numbers = (sent: { events: Ev[] }[]) => sent.flatMap((b) => b.events.map((e) => e.n));

describe('telemetry queue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('flushes 10 s after the first event, not before', () => {
    const { queue, sent } = setup();
    queue.push({ n: 1 });
    vi.advanceTimersByTime(FLUSH_MS / 2);
    queue.push({ n: 2 });
    vi.advanceTimersByTime(FLUSH_MS / 2 - 1);
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(numbers(sent)).toEqual([1, 2]);
    expect(sent[0]?.hidden).toBe(false);
    expect(queue.size).toBe(0);
  });

  it('flushes at once when 50 events are waiting, and the timer sends no empty batch later', () => {
    const { queue, sent } = setup();
    for (let n = 0; n < MAX_BATCH_EVENTS; n++) queue.push({ n });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.events).toHaveLength(MAX_BATCH_EVENTS);
    vi.advanceTimersByTime(FLUSH_MS * 2);
    expect(sent).toHaveLength(1);
  });

  it('marks a flush on hide so the transport can use sendBeacon', () => {
    const { queue, sent } = setup();
    queue.push({ n: 1 });
    queue.flush(true);
    expect(sent.map((s) => s.hidden)).toEqual([true]);
  });

  it('splits batches to stay within 32 KB and drops an event too big on its own', () => {
    const { queue, sent } = setup();
    const pad = 'x'.repeat(6000);
    for (let n = 0; n < 10; n++) queue.push({ n, pad });
    queue.push({ n: 99, pad: 'y'.repeat(MAX_BATCH_BYTES) });
    queue.flush();
    expect(sent.length).toBeGreaterThan(1);
    for (const batch of sent) expect(new TextEncoder().encode(batch.body).length).toBeLessThanOrEqual(MAX_BATCH_BYTES);
    expect(numbers(sent)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('holds events while offline, keeps the newest 500, and sends them once back online', () => {
    const { queue, sent, setOnline } = setup();
    setOnline(false);
    for (let n = 0; n < MAX_QUEUE + 30; n++) queue.push({ n });
    vi.advanceTimersByTime(FLUSH_MS * 3);
    expect(sent).toHaveLength(0);
    expect(queue.size).toBe(MAX_QUEUE);
    setOnline(true);
    vi.advanceTimersByTime(FLUSH_MS);
    const got = numbers(sent);
    expect(got).toHaveLength(MAX_QUEUE);
    expect(got[0]).toBe(30);
    expect(got.at(-1)).toBe(MAX_QUEUE + 29);
  });

  it('clear forgets queued events and stops the timer', () => {
    const { queue, sent } = setup();
    queue.push({ n: 1 });
    queue.clear();
    vi.advanceTimersByTime(FLUSH_MS);
    expect(sent).toHaveLength(0);
  });
});
