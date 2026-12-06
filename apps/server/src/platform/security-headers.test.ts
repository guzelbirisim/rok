import { describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { createTestContext } from '../testing';
import { proxiedImageType, securityHeaders, WEB_CSP, WEB_CSP_HEADER } from './security-headers';

describe('web app CSP', () => {
  it('goes on HTML responses only and keeps Discord able to frame the app', async () => {
    const t = await createTestContext();
    const app = await buildApp(t.services);
    try {
      app.get('/page', (_req, reply) => reply.type('text/html').send('<p>hi</p>'));
      const page = await app.inject({ url: '/page' });
      expect(page.headers[WEB_CSP_HEADER.toLowerCase()]).toBe(WEB_CSP);
      const health = await app.inject({ url: '/api/health' });
      expect(health.headers[WEB_CSP_HEADER.toLowerCase()]).toBeUndefined();
      for (const res of [page, health]) {
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
        expect(res.headers['permissions-policy']).toContain('camera=()');
        // The test server's public address is http://localhost: no HSTS.
        expect(res.headers['strict-transport-security']).toBeUndefined();
      }
    } finally {
      await app.close();
      t.close();
    }
    expect(WEB_CSP).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(WEB_CSP).toMatch(/frame-ancestors [^;]*https:\/\/discord\.com[^;]*https:\/\/\*\.discordsays\.com/);
    expect(WEB_CSP).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });
});

describe('securityHeaders', () => {
  it('adds HSTS only for an https public address, without includeSubDomains', () => {
    expect(securityHeaders('https://rok.example.com')['Strict-Transport-Security']).toBe('max-age=31536000');
    expect(securityHeaders('http://localhost:5174')['Strict-Transport-Security']).toBeUndefined();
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
