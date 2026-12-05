import { describe, expect, it } from 'vitest';
import { isOtherBuild, shortVersion } from './buildInfo';

describe('isOtherBuild', () => {
  it('reloads when the server runs another release', () => {
    expect(isOtherBuild('9f8e7d6', '1a2b3c4')).toBe(true);
    expect(isOtherBuild('v2', 'v1')).toBe(true);
  });

  it('keeps the page on the same release, short or full sha', () => {
    expect(isOtherBuild('1a2b3c4', '1a2b3c4')).toBe(false);
    expect(isOtherBuild('1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d', '1a2b3c4')).toBe(false);
    expect(isOtherBuild('1A2B3C4', '1a2b3c4d5e')).toBe(false);
  });

  it("never reloads over a version it doesn't know, so a dev server or an unversioned build can't loop", () => {
    expect(isOtherBuild('dev', '1a2b3c4')).toBe(false);
    expect(isOtherBuild('1a2b3c4', 'dev')).toBe(false);
    expect(isOtherBuild('', '1a2b3c4')).toBe(false);
  });
});

describe('shortVersion', () => {
  it('shortens a sha and leaves other versions alone', () => {
    expect(shortVersion('1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d')).toBe('1a2b3c4');
    expect(shortVersion('dev')).toBe('dev');
    expect(shortVersion('2026.12.06')).toBe('2026.12.06');
  });
});
