import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { createTRPCClient, createWSClient, wsLink } from '@trpc/client';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { buildApp } from './app';
import { DiscordApiError } from './platform/discord';
import { createTestContext, type TestContext } from './testing';
import type { AppRouter } from './trpc/router';

let t: TestContext;
let app: FastifyInstance;
let url: string;

beforeEach(async () => {
  t = await createTestContext();
  app = await buildApp(t.services);
  await app.listen({ host: '127.0.0.1', port: 0 });
  url = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/trpc`;
});

afterEach(async () => {
  await app.close();
  t.close();
});

function connect(token: string | null) {
  const ws = createWSClient({
    url,
    WebSocket: WebSocket as unknown as typeof globalThis.WebSocket,
    connectionParams: token ? { token } : {},
  });
  return { ws, api: createTRPCClient<AppRouter>({ links: [wsLink({ client: ws })] }) };
}

describe('WebSocket transport', () => {
  it('authenticates with connectionParams and frees presence when the socket closes', async () => {
    const { user } = t.signIn('1', 'alice');
    const token = await t.services.tokens.sign(user.id);
    const { ws, api } = connect(token);

    const first = Promise.withResolvers<string[]>();
    const sub = api.rooms.watch.subscribe(
      { room: { kind: 'web', code: 'abcd' } },
      { onData: (s) => first.resolve(s.members.map((m) => m.name)), onError: first.reject },
    );
    expect(await first.promise).toEqual(['alice']);
    expect(t.services.rooms.isMember('w:abcd', user.id)).toBe(true);

    sub.unsubscribe();
    await ws.close();
    await sleep(50);
    expect(t.services.rooms.isMember('w:abcd', user.id)).toBe(false);
  });

  it('rejects subscriptions without a valid token', async () => {
    const { ws, api } = connect('not-a-token');
    const error = Promise.withResolvers<unknown>();
    api.rooms.watch.subscribe({ room: { kind: 'web', code: 'abcd' } }, { onError: error.resolve });
    expect(await error.promise).toMatchObject({ data: { code: 'UNAUTHORIZED' } });
    await ws.close();
  });

  it('ignores tokens passed in the URL on plain HTTP', async () => {
    const { user } = t.signIn('1', 'alice');
    const token = await t.services.tokens.sign(user.id);
    const params = new URLSearchParams({ connectionParams: JSON.stringify({ token }) });
    const res = await app.inject({ url: `/api/trpc/auth.me?${params}` });
    expect(res.statusCode).toBe(401);
  });
});

describe('error responses', () => {
  async function activitySignIn() {
    const res = await app.inject({ method: 'POST', url: '/api/trpc/auth.activity', payload: { code: 'abc' } });
    return res.json().error as { message: string; data: { code: string; stack?: string } };
  }

  it('hide the details of unexpected failures', async () => {
    vi.spyOn(t.services.discord, 'exchangeCode').mockRejectedValue(new Error('upstream body: secret-detail'));
    const error = await activitySignIn();
    expect(error.data.code).toBe('INTERNAL_SERVER_ERROR');
    expect(error.message).toBe('Something went wrong on our side. Try again.');
    expect(JSON.stringify(error)).not.toContain('secret-detail');
  });

  it('keep the friendly message of deliberate errors', async () => {
    vi.spyOn(t.services.discord, 'exchangeCode').mockRejectedValue(new DiscordApiError(400, 'invalid_grant secret-detail'));
    const error = await activitySignIn();
    expect(error).toMatchObject({ message: 'Discord sign-in failed, try again', data: { code: 'UNAUTHORIZED' } });
    expect(JSON.stringify(error)).not.toContain('secret-detail');
  });
});
