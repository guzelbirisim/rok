import * as Sentry from '@sentry/node';
import { TRPCError } from '@trpc/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UserError } from '../i18n';
import { captureError, closeErrorTracking, initErrorTracking, scrubEvent } from './errors';

const SNOWFLAKE = '123456789012345678';
const TOKEN = `aW50ZXJhY3Rpb246${'x'.repeat(60)}`;

describe('scrubEvent', () => {
  it('drops the user, request details and anything id-like', () => {
    const event = scrubEvent({
      type: undefined,
      user: { id: SNOWFLAKE, username: 'alice' },
      request: {
        url: `https://rok.example/api/share/${SNOWFLAKE}?code=abc`,
        headers: { authorization: 'Bearer x' },
        cookies: { session: 'x' },
        query_string: 'code=abc',
        data: { token: 'x' },
        env: { REMOTE_ADDR: '10.0.0.1' },
      },
      tags: { route: '/api/share/:id', guild: SNOWFLAKE, token: TOKEN },
      extra: { mode: 'standard', who: { userId: SNOWFLAKE } },
      breadcrumbs: [
        { category: 'http', data: { url: '/api/trpc/x?input=1' } },
        { category: 'fetch', data: { url: 'https://discord.com/api' } },
        { category: 'session', message: `user ${SNOWFLAKE} moved`, data: { channelId: SNOWFLAKE, mode: 'standard' } },
      ],
      message: `failed for ${SNOWFLAKE}`,
      exception: { values: [{ type: 'Error', value: `Discord POST /webhooks/${SNOWFLAKE}/${TOKEN} failed` }] },
    });

    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: 'https://rok.example/api/share/:id' });
    expect(event.tags).toEqual({ route: '/api/share/:id' });
    expect(event.extra).toEqual({ mode: 'standard' });
    expect(event.breadcrumbs).toEqual([{ category: 'session', message: 'user :id moved', data: { mode: 'standard' } }]);
    expect(event.message).toBe('failed for :id');
    expect(event.exception?.values?.[0]?.value).toBe('Discord POST /webhooks/:id/:id failed');
  });
});

describe('initErrorTracking', () => {
  it('does nothing without a DSN', () => {
    expect(initErrorTracking({ SENTRY_DSN: undefined, ROK_VERSION: 'v1' })).toBe(false);
    expect(initErrorTracking({ SENTRY_DSN: '', ROK_VERSION: 'v1' })).toBe(false);
    expect(Sentry.isInitialized()).toBe(false);
  });
});

describe('captureError', () => {
  const sent: Sentry.ErrorEvent[] = [];

  beforeAll(() => {
    initErrorTracking(
      { SENTRY_DSN: 'https://public@glitchtip.example/1', ROK_VERSION: 'test-sha' },
      {
        // Records events instead of sending them; no process-level handlers inside the test worker.
        integrations: [],
        transport: (options) =>
          Sentry.createTransport(options, async (request) => {
            for (const line of String(request.body).split('\n')) {
              const item = JSON.parse(line) as Sentry.ErrorEvent;
              if (item.exception) sent.push(item);
            }
            return {};
          }),
      },
    );
  });
  afterAll(() => closeErrorTracking());
  beforeEach(() => {
    sent.length = 0;
  });

  it('reports unexpected errors with their tags, release and environment', async () => {
    captureError(new Error('engine exploded'), { job: 'session-clock', mode: 'standard' });
    await Sentry.flush(1000);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      release: 'test-sha',
      environment: 'dev',
      tags: { job: 'session-clock', mode: 'standard' },
      exception: { values: [{ value: 'engine exploded' }] },
    });
  });

  it('reports the cause of a 5xx TRPCError', async () => {
    captureError(new TRPCError({ code: 'INTERNAL_SERVER_ERROR', cause: new Error('db locked') }), { transport: 'ws', type: 'mutation' });
    await Sentry.flush(1000);
    expect(sent.map((e) => e.exception?.values?.at(-1)?.value)).toEqual(['db locked']);
  });

  it('skips UserError and other expected failures', async () => {
    captureError(new UserError('NOT_FOUND', 'That game is gone.'));
    captureError(new UserError('PRECONDITION_FAILED', 'Sign in first'));
    captureError(new TRPCError({ code: 'BAD_REQUEST' }));
    captureError(Object.assign(new Error('Body is too large'), { statusCode: 413 }));
    await Sentry.flush(1000);
    expect(sent).toEqual([]);
  });
});
