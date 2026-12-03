import type { ModeId } from '@chessdc/shared';
import { describe, expect, it } from 'vitest';
import { describeTimeControl, presetOf } from '../modes/shared/timeControl';
import { inviteLink, parsePlaySearch, parseRoomCode, pickMode, randomRoomCode } from './search';

describe('play search', () => {
  it('keeps short string params only', () => {
    expect(parsePlaySearch({ mode: 'vote', room: 'abcd', extra: 1 })).toEqual({ mode: 'vote', room: 'abcd' });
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
    expect(parseRoomCode('https://chessdc.example/play?room=xyz789')).toBe('xyz789');
    expect(parseRoomCode('ab')).toBeNull();
    expect(parseRoomCode('no spaces')).toBeNull();
    expect(parseRoomCode('https://chessdc.example/play')).toBeNull();
  });

  it('makes readable random codes and links back to them', () => {
    const code = randomRoomCode(() => 0.5);
    expect(code).toMatch(/^[a-z2-9]{6}$/);
    expect(parseRoomCode(inviteLink('https://chessdc.example', code))).toBe(code);
  });
});

describe('time controls', () => {
  it('describes presets and finds them again', () => {
    expect(describeTimeControl({ initialMs: 180_000, incrementMs: 2_000 })).toBe('3+2');
    expect(describeTimeControl(null)).toBe('No clock');
    expect(presetOf(null)?.id).toBe('untimed');
    expect(presetOf({ initialMs: 300_000, incrementMs: 0 })?.id).toBe('5+0');
    expect(presetOf({ initialMs: 420_000, incrementMs: 0 })).toBeUndefined();
  });
});
