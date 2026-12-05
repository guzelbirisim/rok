import { TELEMETRY_LIMITS, telemetryEventSchema } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { browserFamily, languagePart, randomSessionId, stackHash, topFrames } from './helpers';
import { slugId } from './ids';
import { FLUSH_MS, MAX_BATCH_BYTES, MAX_BATCH_EVENTS, MAX_QUEUE } from './queue';

describe('queue copies of the shared limits', () => {
  it('match the schema limits', () => {
    expect({ FLUSH_MS, MAX_BATCH_BYTES, MAX_BATCH_EVENTS, MAX_QUEUE }).toEqual({
      FLUSH_MS: TELEMETRY_LIMITS.flushMs,
      MAX_BATCH_BYTES: TELEMETRY_LIMITS.batchBytes,
      MAX_BATCH_EVENTS: TELEMETRY_LIMITS.batchEvents,
      MAX_QUEUE: TELEMETRY_LIMITS.queueEvents,
    });
  });
});

describe('helpers', () => {
  it('names browser families, checking the ones that also claim Chrome or Safari first', () => {
    const chrome = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
    expect(browserFamily(chrome)).toBe('chrome');
    expect(browserFamily(`${chrome} Edg/131.0`)).toBe('edge');
    expect(browserFamily(`${chrome} OPR/115.0`)).toBe('opera');
    expect(browserFamily('Mozilla/5.0 (Linux; Android 14) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36')).toBe('samsung');
    expect(browserFamily('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('firefox');
    expect(browserFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1')).toBe(
      'safari',
    );
    expect(browserFamily('curl/8.0')).toBe('other');
  });

  it('keeps only the language part', () => {
    expect(languagePart('en-US')).toBe('en');
    expect(languagePart('TR')).toBe('tr');
    expect(languagePart('')).toBe('und');
    expect(languagePart('x-klingon')).toBe('und');
  });

  it('keeps file:line of the top frames, without origin, path, query or column', () => {
    const chrome = [
      'TypeError: x is undefined',
      '    at render (https://rok.example/assets/index-Ab12.js:12:345)',
      '    at http://localhost:5174/src/features/session/SessionScreen.tsx?t=1712345678901:88:9',
      '    at <anonymous>',
    ].join('\n');
    expect(topFrames(chrome)).toEqual(['index-Ab12.js:12', 'SessionScreen.tsx:88']);
    const firefox = 'render@https://rok.example/assets/index-Ab12.js:12:345\n@https://rok.example/assets/vendor.js:3:1';
    expect(topFrames(firefox)).toEqual(['index-Ab12.js:12', 'vendor.js:3']);
    const deep = Array.from({ length: 9 }, (_, i) => `    at f (https://h/a${i}.js:${i + 1}:1)`).join('\n');
    expect(topFrames(deep)).toHaveLength(TELEMETRY_LIMITS.stackFrames);
    expect(topFrames(undefined)).toEqual([]);
  });

  it('hashes stably to 8 hex digits', () => {
    expect(stackHash('TypeError|index.js:12')).toBe(stackHash('TypeError|index.js:12'));
    expect(stackHash('TypeError|index.js:12')).not.toBe(stackHash('TypeError|index.js:13'));
    expect(stackHash('')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('makes session ids the schema accepts', () => {
    const a = randomSessionId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{16,32}$/);
    expect(randomSessionId()).not.toBe(a);
  });

  it('turns labels into ids the schema accepts, and never keeps a long number', () => {
    expect(slugId('Time control')).toBe('time-control');
    expect(slugId("What's a table?")).toBe('what-s-a-table');
    expect(slugId('mode:bughouse')).toBe('mode-bughouse');
    expect(slugId('3+2')).toBe('x-3-2');
    expect(slugId('game 123456789012345678')).toBe('game-n');
    expect(slugId('')).toBe('x-none');
    for (const label of ['Time control', '3+2', 'game 123456789012345678', '', 'A'.repeat(80), '¿Qué?']) {
      const parsed = telemetryEventSchema.safeParse({ ...ENVELOPE, name: 'help_open', kind: 'infoHint', id: slugId(label) });
      expect(parsed.success, label).toBe(true);
    }
  });
});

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
