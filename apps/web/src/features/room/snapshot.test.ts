import { describe, expect, it } from 'vitest';
import { readRoomSnapshot } from './snapshot';

const snapshot = (over: Record<string, unknown> = {}) => ({
  roomId: 'w:abcd',
  communityId: 'w:abcd',
  kind: 'web',
  members: [{ id: '1', name: 'Kai', avatarUrl: '' }],
  memberCount: 412,
  experiments: { variants: {}, surveys: [] },
  sections: { lobby: { challenges: [], tables: [], live: [], counts: { openChallenges: 0, tables: 0, live: 0 } }, tournaments: [] },
  server: { version: 'abc1234', draining: null },
  ...over,
});

describe('readRoomSnapshot', () => {
  it('takes a snapshot from the same build', () => {
    expect(readRoomSnapshot(snapshot(), 'abc1234')).toMatchObject({ ok: true, snapshot: { memberCount: 412 } });
  });

  it('turns down data from another build, so the page reloads before showing it', () => {
    expect(readRoomSnapshot(snapshot({ server: { version: 'def5678', draining: null } }), 'abc1234')).toEqual({
      ok: false,
      reason: 'build',
    });
  });

  it('turns down a snapshot shaped unlike this build expects instead of crashing on it', () => {
    // An older server: no count, lobby without counts, tournaments listing every player.
    const old = snapshot({
      memberCount: undefined,
      sections: { lobby: { challenges: [], tables: [], live: [] }, tournaments: [{ players: [] }] },
    });
    expect(readRoomSnapshot(old, 'abc1234')).toEqual({ ok: false, reason: 'shape' });
    expect(readRoomSnapshot(snapshot({ members: null }), 'abc1234')).toEqual({ ok: false, reason: 'shape' });
    expect(readRoomSnapshot(null, 'abc1234')).toEqual({ ok: false, reason: 'shape' });
    expect(readRoomSnapshot({ roomId: 'w:abcd' }, 'abc1234')).toEqual({ ok: false, reason: 'shape' });
  });
});
