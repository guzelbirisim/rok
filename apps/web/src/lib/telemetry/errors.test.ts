import { telemetryEventSchema } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { describeError } from './errors';

const ENVELOPE = {
  t: 1,
  seq: 0,
  sid: 'a'.repeat(32),
  v: 'dev',
  surface: 'web',
  platform: 'chrome',
  layout: 'web',
  vw: 360,
  vh: 640,
  lang: 'en',
  reducedMotion: false,
  launch: 'normal',
} as const;

describe('describeError', () => {
  it('masks ids, names in quotes, emails and links, and passes the schema', () => {
    const error = new TypeError(`Cannot read "Alice" of user 123456789012345678 at https://rok.example/s/abc123 for alice@example.com`);
    error.stack = `${error.message}\n    at f (https://rok.example/assets/index-Ab12.js:12:345)`;
    const described = describeError(error);
    expect(described.error).toBe('TypeError');
    expect(described.frames).toEqual(['index-Ab12.js:12']);
    expect(described.message).not.toMatch(/\d{6}|Alice|alice|example/);
    const event = { ...ENVELOPE, name: 'client_error', kind: 'error', route: '/s/$id', ...described };
    expect(telemetryEventSchema.safeParse(event).error).toBeUndefined();
  });

  it('handles thrown non-errors and odd error names', () => {
    const odd = new Error('boom');
    odd.name = 'Not a name!';
    expect(describeError(odd).error).toBe('Error');
    const thrown = describeError({ toString: () => 'room 987654321098765432 gone' });
    expect(thrown).toMatchObject({ error: 'Error', frames: [] });
    expect(thrown.message).not.toMatch(/\d/);
    expect(describeError('x').stackHash).toBe(describeError('x').stackHash);
  });
});
