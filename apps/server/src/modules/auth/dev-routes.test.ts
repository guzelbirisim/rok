import { describe, expect, it } from 'vitest';
import { devLoginAllowed } from './dev-routes';

describe('devLoginAllowed', () => {
  const dev = { NODE_ENV: 'development', DEV_LOGIN: '1', PUBLIC_URL: 'http://localhost:5173' } as const;

  it('opens only in development, with DEV_LOGIN=1, on a localhost PUBLIC_URL', () => {
    expect(devLoginAllowed(dev)).toBe(true);
    expect(devLoginAllowed({ ...dev, PUBLIC_URL: 'http://127.0.0.1:3001' })).toBe(true);
    expect(devLoginAllowed({ ...dev, PUBLIC_URL: 'http://[::1]:3001' })).toBe(true);
  });

  it('stays closed in production, without DEV_LOGIN or on a public URL', () => {
    expect(devLoginAllowed({ ...dev, NODE_ENV: 'production' })).toBe(false);
    expect(devLoginAllowed({ ...dev, NODE_ENV: 'test' })).toBe(false);
    expect(devLoginAllowed({ ...dev, DEV_LOGIN: undefined })).toBe(false);
    expect(devLoginAllowed({ ...dev, DEV_LOGIN: 'true' })).toBe(false);
    expect(devLoginAllowed({ ...dev, PUBLIC_URL: 'https://rok.example.trycloudflare.com' })).toBe(false);
    expect(devLoginAllowed({ ...dev, PUBLIC_URL: 'https://localhost.example.com' })).toBe(false);
  });
});
