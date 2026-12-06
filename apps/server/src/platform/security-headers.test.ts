import { describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { createTestContext } from '../testing';
import { proxiedImageType, WEB_CSP, WEB_CSP_HEADER } from './security-headers';

describe('web app CSP', () => {
  it('goes on HTML responses only and keeps Discord able to frame the app', async () => {
    const t = await createTestContext();
    const app = await buildApp(t.services);
    try {
      app.get('/page', (_req, reply) => reply.type('text/html').send('<p>hi</p>'));
      const page = await app.inject({ url: '/page' });
      expect(page.headers[WEB_CSP_HEADER.toLowerCase()]).toBe(WEB_CSP);
      expect((await app.inject({ url: '/api/health' })).headers[WEB_CSP_HEADER.toLowerCase()]).toBeUndefined();
    } finally {
      await app.close();
      t.close();
    }
    expect(WEB_CSP).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(WEB_CSP).toMatch(/frame-ancestors [^;]*https:\/\/discord\.com[^;]*https:\/\/\*\.discordsays\.com/);
    expect(WEB_CSP).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });
});

describe('proxiedImageType', () => {
  it('passes raster images only', () => {
    expect(proxiedImageType('image/png')).toBe('image/png');
    expect(proxiedImageType('IMAGE/JPEG; charset=binary')).toBe('image/jpeg');
    expect(proxiedImageType('image/webp')).toBe('image/webp');
    expect(proxiedImageType('image/gif')).toBe('image/gif');
    expect(proxiedImageType('image/svg+xml')).toBeNull();
    expect(proxiedImageType('text/html')).toBeNull();
    expect(proxiedImageType(null)).toBeNull();
  });
});
