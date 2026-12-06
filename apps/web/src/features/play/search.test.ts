import type { ModeId } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { describeTimeControl, presetOf } from '../modes/shared/timeControl';
import { inviteLink, parsePlaySearch, parseRoomCode, pickMode, randomRoomCode } from './search';

describe('play search', () => {
  it('keeps short string params only', () => {
    expect(parsePlaySearch({ mode: 'bughouse', room: 'abcd', extra: 1 })).toEqual({ mode: 'bughouse', room: 'abcd' });
    expect(parsePlaySearch({ mode: 3, room: 'x'.repeat(40) })).toEqual({});
  });

  it('falls back to a known mode', () => {
    const known = (id: string): id is ModeId => id === 'standard';
    expect(pickMode('standard', known, 'standard')).toBe('standard');
    expect(pickMode('fourplayer', known, 'standard')).toBe('standard');
    expect(pickMode(undefined, known, 'standard')).toBe('standard');
  });
});

describe('room codes', () => {
  it('accepts codes and invite links, rejects junk', () => {
    expect(parseRoomCode('  AbCd12 ')).toBe('abcd12');
    expect(parseRoomCode('https://rok.example/play?room=xyz789')).toBe('xyz789');
    expect(parseRoomCode('ab')).toBeNull();
    expect(parseRoomCode('no spaces')).toBeNull();
    expect(parseRoomCode('https://rok.example/play')).toBeNull();
  });

  it('makes readable, unguessable random codes and links back to them', () => {
    const code = randomRoomCode();
    expect(code).toMatch(/^[a-hjkmnp-z2-9]{10}$/);
    expect(randomRoomCode()).not.toBe(code);
    expect(parseRoomCode(inviteLink('https://rok.example', code))).toBe(code);
    // Older 6-letter codes still open their rooms.
    expect(parseRoomCode('abc234')).toBe('abc234');
  });

  it('draws every letter evenly, skipping bytes that would bias the code', () => {
    // 248 and up would favour the first letters (256 isn't a multiple of 31), so they're skipped.
    const bytes = [255, 248, 0, 30, 31, 247, 1, 2, 3, 4, 5, 6, 7];
    let next = 0;
    const code = randomRoomCode((n) => Uint8Array.from({ length: n }, () => bytes[next++ % bytes.length]!));
    expect(code).toBe('a9a9bcdefg');
  });
});

describe('time controls', () => {
  it('describes presets and finds them again', () => {
    expect(inEnglish(describeTimeControl({ initialMs: 180_000, incrementMs: 2_000 }))).toBe('3+2');
    expect(inEnglish(describeTimeControl(null))).toBe('No clock');
    expect(presetOf(null)?.id).toBe('untimed');
    expect(presetOf({ initialMs: 300_000, incrementMs: 0 })?.id).toBe('5+0');
    expect(presetOf({ initialMs: 420_000, incrementMs: 0 })).toBeUndefined();
  });
});
