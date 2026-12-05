import type { AddressInfo } from 'node:net';
import { LOCALES } from '@rok/shared';
import { createTRPCClient, createWSClient, wsLink } from '@trpc/client';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { buildApp } from '../app';
import { createTestContext, type TestContext } from '../testing';
import type { AppRouter } from '../trpc/router';
import { i18nFor, loadCatalog, UserError } from '.';

describe('server catalogs', () => {
  it('reads Turkish from its .po file, keyed by the English text', () => {
    expect(loadCatalog('tr')['Sign in first']).toBeDefined();
    expect(i18nFor('tr')._('Sign in first')).toBe('Önce giriş yap');
  });

  it('renders English from the source text, with values', () => {
    expect(i18nFor('en')._('Sign in first')).toBe('Sign in first');
    expect(i18nFor('en')._('{count, plural, one {# game} other {# games}}', { count: 2 })).toBe('2 games');
  });

  // Every language has a catalog in every area, translated or not, so any locale a client sends loads.
  it.each(LOCALES)('%s falls back to English for text without a translation', (locale) => {
    expect(i18nFor(locale)._('Hello {name}', { name: 'Ada' })).toBe('Hello Ada');
  });

  it('keeps UserError.message in English and localizes on request', () => {
    const error = new UserError('UNAUTHORIZED', 'Sign in first');
    expect(error.message).toBe('Sign in first');
    expect(error.localized('tr')).toBe('Önce giriş yap');
  });
});

describe('error messages in the caller language', () => {
  let t: TestContext;
  let app: FastifyInstance;

  beforeEach(async () => {
    t = await createTestContext();
    app = await buildApp(t.services);
  });

  afterEach(async () => {
    await app.close();
    t.close();
  });

  async function me(headers: Record<string, string>): Promise<string> {
    const res = await app.inject({ url: '/api/trpc/auth.me', headers });
    return res.json().error.message;
  }

  it('follows Accept-Language over HTTP', async () => {
    expect(await me({ 'accept-language': 'tr' })).toBe('Önce giriş yap');
    expect(await me({ 'accept-language': 'ja-JP,tr;q=0.8,en;q=0.5' })).toBe('Önce giriş yap');
    expect(await me({ 'accept-language': 'en-US,en;q=0.9' })).toBe('Sign in first');
    expect(await me({})).toBe('Sign in first');
  });

  it('localizes masked unexpected failures too', async () => {
    vi.spyOn(t.services.discord, 'exchangeCode').mockRejectedValue(new Error('upstream body'));
    const res = await app.inject({
      method: 'POST',
      url: '/api/trpc/auth.activity',
      payload: { code: 'abc' },
      headers: { 'accept-language': 'tr' },
    });
    expect(res.json().error.message).toBe('Bizim tarafta bir şeyler ters gitti. Tekrar dene.');
  });

  it('follows the socket connectionParams locale', async () => {
    await app.listen({ host: '127.0.0.1', port: 0 });
    const ws = createWSClient({
      url: `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/trpc`,
      WebSocket: WebSocket as unknown as typeof globalThis.WebSocket,
      connectionParams: { locale: 'tr' },
    });
    const api = createTRPCClient<AppRouter>({ links: [wsLink({ client: ws })] });
    const error = Promise.withResolvers<unknown>();
    api.rooms.watch.subscribe({ room: { kind: 'web', code: 'abcd' } }, { onError: error.resolve });
    expect(await error.promise).toMatchObject({ message: 'Önce giriş yap' });
    await ws.close();
  });
});
