import { EventEmitter, once } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { roomRefSchema } from '@rok/shared';
import { createTRPCClient, createWSClient, wsLink } from '@trpc/client';
import type { CreateFastifyContextOptions } from '@trpc/server/adapters/fastify';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { buildApp } from '../app';
import { FakeTime } from '../sessions/testing';
import { createTestContext, feed, type TestContext, testEnv } from '../testing';
import { createContextFactory } from '../trpc/context';
import type { AppRouter } from '../trpc/router';
import { DiscordApi, DiscordApiError } from './discord';
import { clientIp, DAILY_CAPS, Limits, MAX_HTTP_BATCH, MAX_SOCKETS_PER_USER, MAX_SUBSCRIPTIONS_PER_SOCKET, QUOTAS } from './limits';

const request = (remoteAddress: string, forwardedFor?: string) =>
  ({ headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}, socket: { remoteAddress } }) as unknown as IncomingMessage;

describe('Limits', () => {
  it('lets a burst through, then refills at the quota’s pace, per key', () => {
    const time = new FakeTime();
    const limits = new Limits(time);
    const { burst, perMinute } = QUOTAS.gameSave;
    for (let i = 0; i < burst; i++) expect(limits.take('gameSave', 'user:1')).toBe(true);
    expect(limits.take('gameSave', 'user:1')).toBe(false);
    expect(limits.take('gameSave', 'user:2')).toBe(true);
    time.advance(60_000 / perMinute);
    expect(limits.take('gameSave', 'user:1')).toBe(true);
    expect(limits.take('gameSave', 'user:1')).toBe(false);
  });

  it('charges only rooms the user wasn’t in during the last 10 minutes', () => {
    const time = new FakeTime();
    const limits = new Limits(time);
    for (let i = 0; i < QUOTAS.newRoom.burst; i++) expect(limits.takeNew('newRoom', 'user:1', `w:room${i}`)).toBe(true);
    expect(limits.takeNew('newRoom', 'user:1', 'w:another')).toBe(false);
    // Coming back (a reconnect) is free.
    expect(limits.takeNew('newRoom', 'user:1', 'w:room0')).toBe(true);
  });

  it('caps how many different things someone asks about in a day; repeats are free', () => {
    const time = new FakeTime();
    const limits = new Limits(time);
    const people = Array.from({ length: DAILY_CAPS.reported }, (_, i) => `p${i}`);
    expect(limits.takeDistinct('reported', 'user:1', people)).toBe(true);
    expect(limits.takeDistinct('reported', 'user:1', people)).toBe(true);
    expect(limits.takeDistinct('reported', 'user:1', ['p0', 'another'])).toBe(false);
    expect(limits.takeDistinct('reported', 'user:2', ['another'])).toBe(true);
    time.advance(24 * 60 * 60_000);
    expect(limits.takeDistinct('reported', 'user:1', ['another'])).toBe(true);
  });

  it('forgets the least recently used buckets past its size, so memory stays bounded', () => {
    const limits = new Limits(new FakeTime(), 2);
    for (let i = 0; i < QUOTAS.chesscom.burst; i++) limits.take('chesscom', 'c');
    expect(limits.take('chesscom', 'c')).toBe(false);
    limits.take('chesscom', 'd');
    limits.take('chesscom', 'e');
    // c was forgotten: a forgotten bucket is a full one.
    expect(limits.take('chesscom', 'c')).toBe(true);
  });

  it('counts open sockets per key up to a ceiling; a release is counted once', () => {
    const limits = new Limits(new FakeTime());
    const first = limits.openSocket('ip:a', 2);
    const second = limits.openSocket('ip:a', 2);
    expect(limits.openSocket('ip:a', 2)).toBeNull();
    first?.();
    first?.();
    expect(limits.openSocket('ip:a', 2)).not.toBeNull();
    expect(limits.openSocket('ip:a', 2)).toBeNull();
    second?.();
    expect(limits.openSocket('ip:b', 2)).not.toBeNull();
  });
});

describe('clientIp', () => {
  it('trusts exactly the configured proxy hops, so a client can’t pick its own address', () => {
    expect(clientIp(request('10.0.0.1', '203.0.113.7'), 0)).toBe('10.0.0.1');
    expect(clientIp(request('10.0.0.1', '203.0.113.7'), 1)).toBe('203.0.113.7');
    expect(clientIp(request('10.0.0.1', 'made-up, 203.0.113.7'), 1)).toBe('203.0.113.7');
    expect(clientIp(request('10.0.0.2', '203.0.113.7, 10.0.0.1'), 2)).toBe('203.0.113.7');
    // Fewer hops than configured (a request that skipped a proxy): the furthest address there is.
    expect(clientIp(request('10.0.0.1'), 1)).toBe('10.0.0.1');
  });

  it('counts an IPv6 client by its /64 and an IPv4-mapped address as IPv4', () => {
    expect(clientIp(request('2001:db8:1:2:aaaa::1'), 0)).toBe('2001:db8:1:2::/64');
    expect(clientIp(request('2001:db8:1:2:ffff:ffff:ffff:ffff'), 0)).toBe('2001:db8:1:2::/64');
    expect(clientIp(request('::1'), 0)).toBe('0:0:0:0::/64');
    expect(clientIp(request('::ffff:203.0.113.7'), 0)).toBe('203.0.113.7');
  });
});

describe('room ids', () => {
  it('take only letters, digits and dashes for a Discord instance', () => {
    const discord = (instanceId: string) => roomRefSchema.safeParse({ kind: 'discord', instanceId }).success;
    expect(discord('i-1213456789-gc-912952092627435520-912952092627435521')).toBe(true);
    expect(discord('..')).toBe(false);
    expect(discord('a/b')).toBe(false);
    expect(discord('x'.repeat(101))).toBe(false);
  });
});

describe('Discord activity instances', () => {
  afterEach(() => vi.unstubAllGlobals());

  const answer = (body: unknown) => vi.stubGlobal('fetch', async () => Response.json(body));

  it('are checked before anyone relies on them', async () => {
    const discord = new DiscordApi(testEnv);
    const instance = {
      application_id: '100',
      instance_id: 'i-1',
      launch_id: '1',
      location: { id: 'gc-1', kind: 'gc', channel_id: '2', guild_id: '3' },
      users: ['7'],
    };
    answer(instance);
    expect(await discord.getActivityInstance('i-1')).toEqual(instance);
    answer({ ...instance, users: 'everyone' });
    await expect(discord.getActivityInstance('i-1')).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
  });
});

describe('quotas on calls', () => {
  let t: TestContext;

  beforeEach(async () => {
    t = await createTestContext();
  });
  afterEach(() => t.close());

  it('answer 429 with a friendly message once a user saves too many games', async () => {
    const alice = t.signIn('1', 'alice');
    // Counted before the input is read: even refused saves cost.
    for (let i = 0; i < QUOTAS.gameSave.burst; i++) {
      await expect(alice.api.games.save({ pgn: 'x' } as never)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    }
    await expect(alice.api.games.save({ pgn: 'x' } as never)).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: 'Slow down a little, then try again in a minute.',
    });
    // Someone else is not affected.
    await expect(t.signIn('2', 'bob').api.games.save({ pgn: 'x' } as never)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('count only failed Activity sign-ins, then refuse before asking Discord', async () => {
    const exchange = vi.spyOn(t.services.discord, 'exchangeCode').mockRejectedValue(new DiscordApiError(400, 'invalid_grant'));
    for (let i = 0; i < QUOTAS.signInFailures.burst; i++) {
      await expect(t.anon.auth.activity({ code: 'junk' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    }
    await expect(t.anon.auth.activity({ code: 'junk' })).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    expect(exchange).toHaveBeenCalledTimes(QUOTAS.signInFailures.burst);
  });

  it('limit the new rooms a user opens a minute, not coming back to one', async () => {
    const alice = t.signIn('1', 'alice');
    const controller = new AbortController();
    const api = alice.connect(controller.signal);
    const open = async (code: string) => feed(await api.rooms.watch({ room: { kind: 'web', code } })).next();
    for (let i = 0; i < QUOTAS.newRoom.burst; i++) await open(`room${i}`);
    await expect(open('roomx')).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    await open('room0');
    controller.abort();
  });
});

describe('sockets', () => {
  let t: TestContext;
  let app: FastifyInstance;
  let port: number;

  beforeEach(async () => {
    t = await createTestContext();
    app = await buildApp(t.services);
    await app.listen({ host: '127.0.0.1', port: 0 });
    port = (app.server.address() as AddressInfo).port;
  });
  afterEach(async () => {
    await app.close();
    t.close();
  });

  it('close on a message over 64 KiB', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/trpc`);
    await once(ws, 'open');
    const closed = once(ws, 'close');
    ws.send('x'.repeat(100 * 1024));
    // ws closes it with 1009 (too big); the client may only see the connection drop (1006).
    expect([1006, 1009]).toContain((await closed)[0]);
  });

  it('hold at most MAX_SUBSCRIPTIONS_PER_SOCKET feeds, and free a slot when one stops', async () => {
    const ws = createWSClient({ url: `ws://127.0.0.1:${port}/api/trpc`, WebSocket: WebSocket as unknown as typeof globalThis.WebSocket });
    const api = createTRPCClient<AppRouter>({ links: [wsLink({ client: ws })] });
    const subscribe = () => {
      const started = Promise.withResolvers<void>();
      const sub = api.server.watch.subscribe(undefined, { onData: () => started.resolve(), onError: started.reject });
      return { sub, started: started.promise };
    };
    const subs = [];
    for (let i = 0; i < MAX_SUBSCRIPTIONS_PER_SOCKET; i++) {
      const s = subscribe();
      await s.started;
      subs.push(s.sub);
    }
    await expect(subscribe().started).rejects.toMatchObject({ data: { code: 'TOO_MANY_REQUESTS' } });
    subs[0]?.unsubscribe();
    await sleep(50);
    await subscribe().started;
    await ws.close();
  });

  it('take HTTP batches of at most MAX_HTTP_BATCH calls and bodies up to 256 KiB', async () => {
    const batch = (n: number) => {
      const input = Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { id: 'nope' }]));
      const paths = Array(n).fill('games.get').join(',');
      return app.inject({ url: `/api/trpc/${paths}?batch=1&input=${encodeURIComponent(JSON.stringify(input))}` });
    };
    expect((await batch(MAX_HTTP_BATCH)).statusCode).toBe(404);
    expect((await batch(MAX_HTTP_BATCH + 1)).statusCode).toBe(400);
    const big = await app.inject({
      method: 'POST',
      url: '/api/trpc/games.save',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ pgn: 'x'.repeat(300 * 1024) }),
    });
    expect(big.statusCode).toBe(413);
  });

  it('allow a user MAX_SOCKETS_PER_USER at once', async () => {
    const { user } = t.signIn('1', 'alice');
    const token = await t.services.tokens.sign(user.id);
    const createContext = createContextFactory(t.services);
    const open = () => {
      const socket = Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, send: () => undefined, bufferedAmount: 0 });
      const opts = { req: request('127.0.0.1'), res: socket, info: { connectionParams: { token } } };
      return { socket, context: createContext(opts as unknown as CreateFastifyContextOptions) };
    };
    const sockets = [];
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i++) {
      const { socket, context } = open();
      await context;
      sockets.push(socket);
    }
    await expect(open().context).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    sockets[0]?.emit('close');
    await expect(open().context).resolves.toMatchObject({ user: { id: user.id } });
  });
});
