import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChesscomClient, type FetchFn, TTL } from './client';

const profile = (username: string) => ({ username, url: `https://www.chess.com/member/${username}` });

function stub(handler: (url: string) => Response | Promise<Response> = (url) => Response.json(profile(url.split('/').pop()!))) {
  const calls: string[] = [];
  const fetch: FetchFn = async (url) => {
    calls.push(url);
    return handler(url);
  };
  return { calls, fetch };
}

describe('ChesscomClient cache', () => {
  it('serves profiles from cache until the TTL passes', async () => {
    let now = 1_000_000;
    const { calls, fetch } = stub();
    const client = new ChesscomClient({ contact: 'x', fetch, now: () => now });
    await client.profile('Alice');
    await client.profile('alice');
    expect(calls).toHaveLength(1);
    now += TTL.profile - 1;
    await client.profile('alice');
    expect(calls).toHaveLength(1);
    now += 2;
    await client.profile('alice');
    expect(calls).toHaveLength(2);
  });

  it('bypasses the cache for fresh profile reads and stores the result', async () => {
    const { calls, fetch } = stub();
    const client = new ChesscomClient({ contact: 'x', fetch });
    await client.profile('alice');
    await client.profile('alice', { fresh: true });
    await client.profile('alice');
    expect(calls).toHaveLength(2);
  });

  it('keeps past months much longer than the current month', async () => {
    let now = Date.UTC(2026, 11, 3);
    const { calls, fetch } = stub(() => Response.json({ games: [] }));
    const client = new ChesscomClient({ contact: 'x', fetch, now: () => now });
    await client.monthGames('alice', 2026, 12);
    await client.monthGames('alice', 2026, 11);
    now += TTL.currentMonth + 1;
    await client.monthGames('alice', 2026, 12);
    await client.monthGames('alice', 2026, 11);
    expect(calls.map((c) => c.slice(-7))).toEqual(['2026/12', '2026/11', '2026/12']);
  });

  it('does not cache failures', async () => {
    let status = 500;
    const { calls, fetch } = stub(() => (status === 200 ? Response.json(profile('alice')) : new Response('', { status })));
    const client = new ChesscomClient({ contact: 'x', fetch });
    await expect(client.profile('alice')).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
    status = 200;
    await expect(client.profile('alice')).resolves.toMatchObject({ username: 'alice' });
    expect(calls).toHaveLength(2);
  });
});

describe('ChesscomClient requests', () => {
  it('runs requests one at a time and shares identical in-flight requests', async () => {
    const gates: (() => void)[] = [];
    const { calls, fetch } = stub(async (url) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      gates.push(resolve);
      await promise;
      return Response.json(profile(url.split('/').pop()!));
    });
    const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
    const client = new ChesscomClient({ contact: 'x', fetch });
    const all = Promise.all([client.profile('a1a'), client.profile('b2b'), client.profile('c3c'), client.profile('a1a')]);
    for (let i = 0; i < 3; i++) {
      await settle();
      // The next request only starts once the previous one finished.
      expect(calls).toHaveLength(i + 1);
      gates[i]!();
    }
    expect((await all).map((r) => r.username)).toEqual(['a1a', 'b2b', 'c3c', 'a1a']);
    expect(calls).toHaveLength(3);
  });

  it('keeps the queue going after a failed request', async () => {
    const { fetch } = stub((url) => (url.endsWith('/bad') ? new Response('', { status: 404 }) : Response.json(profile('good'))));
    const client = new ChesscomClient({ contact: 'x', fetch });
    const [bad, good] = await Promise.allSettled([client.profile('bad'), client.profile('good')]);
    expect(bad).toMatchObject({ status: 'rejected', reason: { code: 'NOT_FOUND', message: 'No chess.com player with that name' } });
    expect(good).toMatchObject({ status: 'fulfilled' });
  });

  it('maps rate limiting, network failures and junk to clear errors', async () => {
    const busy = new ChesscomClient({ contact: 'x', fetch: async () => new Response('', { status: 429 }) });
    await expect(busy.profile('alice')).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    const down = new ChesscomClient({
      contact: 'x',
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
    });
    await expect(down.profile('alice')).rejects.toMatchObject({
      code: 'BAD_GATEWAY',
      message: "Couldn't reach chess.com. Try again in a moment.",
    });
    const junk = new ChesscomClient({ contact: 'x', fetch: async () => Response.json({ nope: true }) });
    await expect(junk.profile('alice')).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
  });

  it('sends the contact in the User-Agent', async () => {
    let ua: string | null = null;
    const client = new ChesscomClient({
      contact: 'me@example.com',
      fetch: async (_url, init) => {
        ua = new Headers(init?.headers).get('user-agent');
        return Response.json(profile('alice'));
      },
    });
    await client.profile('alice');
    expect(ua).toBe('chessdc/0.2 (contact: me@example.com)');
  });

  it('lists archive months newest first', async () => {
    const base = 'https://api.chess.com/pub/player/alice/games';
    const client = new ChesscomClient({
      contact: 'x',
      fetch: async () => Response.json({ archives: [`${base}/2025/12`, `${base}/2026/01`] }),
    });
    expect(await client.archives('alice')).toEqual([
      { year: 2026, month: 1 },
      { year: 2025, month: 12 },
    ]);
  });
});

describe('ChesscomClient limits', () => {
  afterEach(() => vi.useRealTimers());

  /** A fetch whose answer never comes; it only fails when its signal aborts, like the real one. */
  const hanging: FetchFn = (_url, init) =>
    new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));

  it('gives up on a slow request at the deadline and keeps the queue moving', async () => {
    vi.useFakeTimers();
    let slow = true;
    const client = new ChesscomClient({
      contact: 'x',
      timeoutMs: 1000,
      fetch: (url, init) => (slow ? hanging(url, init) : Promise.resolve(Response.json(profile('good')))),
    });
    const first = client.profile('slow');
    const second = client.profile('good');
    const firstFailed = expect(first).rejects.toMatchObject({ code: 'GATEWAY_TIMEOUT' });
    await vi.advanceTimersByTimeAsync(999);
    slow = false;
    await vi.advanceTimersByTimeAsync(1);
    await firstFailed;
    await expect(second).resolves.toMatchObject({ username: 'good' });
  });

  it('counts reading the body against the deadline', async () => {
    vi.useFakeTimers();
    const client = new ChesscomClient({
      contact: 'x',
      timeoutMs: 1000,
      fetch: async (_url, init) =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('{"username":'));
              init?.signal?.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
            },
          }),
        ),
    });
    const call = expect(client.profile('alice')).rejects.toMatchObject({ code: 'GATEWAY_TIMEOUT' });
    await vi.advanceTimersByTimeAsync(1000);
    await call;
  });

  it('turns new lookups away when the queue is full, but still shares identical ones', async () => {
    const gates: (() => void)[] = [];
    const client = new ChesscomClient({
      contact: 'x',
      maxPending: 2,
      fetch: async (url) => {
        await new Promise<void>((resolve) => gates.push(resolve));
        return Response.json(profile(url.split('/').pop()!));
      },
    });
    /** Opens each request's gate as it reaches chess.com until `work` settles. */
    async function release<T>(work: Promise<T>): Promise<T> {
      let done = false;
      void work.finally(() => {
        done = true;
      });
      while (!done) {
        await new Promise((r) => setImmediate(r));
        gates.shift()?.();
      }
      return work;
    }
    const a = client.profile('a1a');
    const b = client.profile('b2b');
    await expect(client.profile('c3c')).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    const again = client.profile('a1a');
    await expect(release(Promise.all([a, b, again]))).resolves.toHaveLength(3);
    // Room again once the queue drained.
    await expect(release(client.profile('c3c'))).resolves.toMatchObject({ username: 'c3c' });
  });
});
