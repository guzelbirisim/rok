import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { createTestContext, type TestContext } from '../../testing';

let t: TestContext;
let app: FastifyInstance;
const fetched: string[] = [];

beforeEach(async () => {
  fetched.length = 0;
  vi.stubGlobal('fetch', async (input: string | URL) => {
    fetched.push(String(input));
    return new Response('PNG', { headers: { 'content-type': 'image/png' } });
  });
  t = await createTestContext();
  app = await buildApp(t.services);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await app.close();
  t.close();
});

describe('user avatars', () => {
  it('hands out same-origin, versioned avatar paths', () => {
    const custom = t.services.users.upsertFromDiscord({ id: '80351110224678912', username: 'a', global_name: null, avatar: 'abc123' });
    expect(custom.avatarUrl).toBe('/api/users/80351110224678912/avatar?v=abc123.png');
    const fallback = t.signIn('2', 'bob').user;
    expect(fallback.avatarUrl).toMatch(/^\/api\/users\/2\/avatar\?v=\d\.png$/);
  });

  it('proxies the Discord picture with cache headers', async () => {
    const user = t.services.users.upsertFromDiscord({ id: '80351110224678912', username: 'a', global_name: null, avatar: 'abc123' });
    const res = await app.inject({ url: user.avatarUrl });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toContain('max-age=86400');
    expect(res.body).toBe('PNG');
    expect(fetched).toEqual(['https://cdn.discordapp.com/avatars/80351110224678912/abc123.png?size=128']);
  });

  it('404s for unknown users without fetching anything', async () => {
    expect((await app.inject({ url: '/api/users/nobody/avatar' })).statusCode).toBe(404);
    expect(fetched).toEqual([]);
  });

  it('fetches each picture from Discord once, however often and however many at once it is asked for', async () => {
    const user = t.services.users.upsertFromDiscord({ id: '80351110224678912', username: 'a', global_name: null, avatar: 'abc123' });
    const first = await Promise.all([app.inject({ url: user.avatarUrl }), app.inject({ url: user.avatarUrl })]);
    const again = await app.inject({ url: user.avatarUrl });
    for (const res of [...first, again]) {
      expect(res.statusCode).toBe(200);
      expect(res.body).toBe('PNG');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    }
    expect(fetched).toHaveLength(1);
    // A new picture is a new URL.
    const changed = t.services.users.upsertFromDiscord({ id: '80351110224678912', username: 'a', global_name: null, avatar: 'def456' });
    expect((await app.inject({ url: changed.avatarUrl })).statusCode).toBe(200);
    expect(fetched).toEqual([
      'https://cdn.discordapp.com/avatars/80351110224678912/abc123.png?size=128',
      'https://cdn.discordapp.com/avatars/80351110224678912/def456.png?size=128',
    ]);
  });
});
