import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { createTestContext, type TestContext } from '../../testing';
import { HANDOFF_COOKIE, LoginHandoffs } from './handoff';

let t: TestContext;
let app: FastifyInstance;

beforeEach(async () => {
  t = await createTestContext();
  app = await buildApp(t.services);
  vi.spyOn(t.discord, 'exchangeCode').mockResolvedValue({ access_token: 'discord-access', scope: 'identify' });
  vi.spyOn(t.discord, 'getCurrentUser').mockResolvedValue({ id: '42', username: 'alice', global_name: 'Alice', avatar: null });
});

afterEach(async () => {
  await app.close();
  t.close();
});

function cookiesOf(res: { headers: Record<string, unknown> }): string[] {
  const header = res.headers['set-cookie'];
  return Array.isArray(header) ? header.map(String) : header ? [String(header)] : [];
}

function cookieValue(res: { headers: Record<string, unknown> }, name: string): string | null {
  const cookie = cookiesOf(res).find((c) => c.startsWith(`${name}=`));
  return cookie ? (cookie.split(';')[0]?.slice(name.length + 1) ?? null) : null;
}

/** Runs the Discord redirect flow in one "browser" and returns the callback response. */
async function signInThroughDiscord(returnTo = '/play') {
  const login = await app.inject({ method: 'GET', url: `/api/auth/discord/login?returnTo=${encodeURIComponent(returnTo)}` });
  const state = new URL(String(login.headers.location)).searchParams.get('state')!;
  const nonce = cookieValue(login, 'chessdc_oauth')!;
  return app.inject({
    method: 'GET',
    url: `/api/auth/discord/callback?code=abc&state=${state}`,
    headers: { cookie: `chessdc_oauth=${nonce}` },
  });
}

describe('website sign-in handoff', () => {
  it('redirects to /auth/done without a token and parks the session behind an HttpOnly cookie', async () => {
    const callback = await signInThroughDiscord('/play');

    const location = new URL(String(callback.headers.location));
    expect(location.pathname).toBe('/auth/done');
    expect(new URLSearchParams(location.hash.slice(1)).get('returnTo')).toBe('/play');
    expect(location.href).not.toMatch(/token/i);
    const cookie = cookiesOf(callback).find((c) => c.startsWith(`${HANDOFF_COOKIE}=`));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Path=\/api\/auth/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it('gives the token once to the browser holding the cookie', async () => {
    const callback = await signInThroughDiscord();
    const handoff = cookieValue(callback, HANDOFF_COOKIE)!;

    const first = await app.inject({ method: 'POST', url: '/api/auth/handoff', headers: { cookie: `${HANDOFF_COOKIE}=${handoff}` } });
    expect(first.statusCode).toBe(200);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(await t.services.tokens.verify(first.json<{ token: string }>().token)).toBe('42');
    expect(cookieValue(first, HANDOFF_COOKIE)).toBe('');

    const replay = await app.inject({ method: 'POST', url: '/api/auth/handoff', headers: { cookie: `${HANDOFF_COOKIE}=${handoff}` } });
    expect(replay.statusCode).toBe(401);
  });

  it('refuses browsers without a handoff cookie or with a made-up one', async () => {
    await signInThroughDiscord();
    expect((await app.inject({ method: 'POST', url: '/api/auth/handoff' })).statusCode).toBe(401);
    const forged = await app.inject({ method: 'POST', url: '/api/auth/handoff', headers: { cookie: `${HANDOFF_COOKIE}=forged` } });
    expect(forged.statusCode).toBe(401);
  });

  it('starts no handoff when the OAuth nonce cookie is missing', async () => {
    const login = await app.inject({ method: 'GET', url: '/api/auth/discord/login?returnTo=/play' });
    const state = new URL(String(login.headers.location)).searchParams.get('state')!;
    const callback = await app.inject({ method: 'GET', url: `/api/auth/discord/callback?code=abc&state=${state}` });

    expect(String(callback.headers.location)).toMatch(/\/\?signin=expired$/);
    expect(cookieValue(callback, HANDOFF_COOKIE)).toBeNull();
    expect(t.discord.exchangeCode).not.toHaveBeenCalled();
  });
});

describe('LoginHandoffs', () => {
  it('expires unredeemed handoffs', () => {
    let now = 1_000;
    const handoffs = new LoginHandoffs({ ttlMs: 60_000, now: () => now });
    const fresh = handoffs.create('u1');
    const stale = handoffs.create('u2');
    expect(handoffs.redeem(fresh)).toBe('u1');
    now += 60_000;
    expect(handoffs.redeem(stale)).toBeNull();
  });
});
