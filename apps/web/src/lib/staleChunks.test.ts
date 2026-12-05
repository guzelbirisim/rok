import { describe, expect, it } from 'vitest';
import { isStaleChunkError, mayReloadForStaleChunk } from './staleChunks';

describe('mayReloadForStaleChunk', () => {
  const now = 1_000_000;

  it('reloads the first time a chunk is missing', () => {
    expect(mayReloadForStaleChunk(null, now)).toBe(true);
  });

  it("doesn't reload again within a minute, so a chunk that's really missing can't loop", () => {
    expect(mayReloadForStaleChunk(now - 5_000, now)).toBe(false);
    expect(mayReloadForStaleChunk(now - 60_000, now)).toBe(false);
  });

  it('reloads again for a later deploy', () => {
    expect(mayReloadForStaleChunk(now - 60_001, now)).toBe(true);
  });

  it('treats a reload "in the future" (the clock moved back) by its distance', () => {
    expect(mayReloadForStaleChunk(now + 5_000, now)).toBe(false);
  });
});

describe('isStaleChunkError', () => {
  it('knows the failed dynamic import of each browser', () => {
    for (const message of [
      'Failed to fetch dynamically imported module: https://rok.example/assets/UserMenu-a1b2.js',
      'error loading dynamically imported module: https://rok.example/assets/UserMenu-a1b2.js',
      'Importing a module script failed.',
      'Unable to preload CSS for /assets/UserMenu-a1b2.css',
    ]) {
      expect(isStaleChunkError(new TypeError(message))).toBe(true);
    }
  });

  it('leaves real crashes to the error screen', () => {
    expect(isStaleChunkError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(isStaleChunkError('Failed to fetch dynamically imported module')).toBe(false);
  });
});
