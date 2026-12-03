import type { ModeSetup, RoomSnapshot } from '@chessdc/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { modes } from '../../modes';
import { createLiveTestContext, type LiveTestContext, ROOM, tick, trioMode } from '../../sessions/testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext({ modes: { ...modes, trio: trioMode } });
});

afterEach(() => t.close());

const setup: ModeSetup = { mode: 'standard', config: { timeControl: { initialMs: 300_000, incrementMs: 0 }, color: 'black' } };

async function inRoom(...ids: string[]) {
  const list = [];
  for (const id of ids) {
    const p = t.signIn(id, `p${id}`);
    const joined = await p.join();
    list.push({ p, ...joined });
  }
  return list;
}

async function sectionWhere(
  snapshots: { next(): Promise<RoomSnapshot> },
  pred: (s: NonNullable<RoomSnapshot['sections']['lobby']>) => boolean,
) {
  for (;;) {
    const lobby = (await snapshots.next()).sections.lobby;
    if (lobby && pred(lobby)) return lobby;
  }
}

describe('challenges', () => {
  it('lets anyone else in the room accept an open challenge and shows the game in the room', async () => {
    const [alice, bob, carol] = await inRoom('1', '2', '3');
    const challenge = await alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    expect(challenge).toMatchObject({ from: { id: '1' }, to: null, setup });
    await sectionWhere(bob!.snapshots, (l) => l.challenges.length === 1);

    await expect(alice!.p.api.lobby.accept({ id: challenge.id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    const { sessionId } = await carol!.p.api.lobby.accept({ id: challenge.id });
    // Alice chose black.
    const game = t.services.sessions.view(sessionId, null);
    expect(game.seats.map((s) => [s.id, s.user?.id])).toEqual([
      ['white', '3'],
      ['black', '1'],
    ]);

    const lobby = await sectionWhere(bob!.snapshots, (l) => l.live.length === 1);
    expect(lobby.challenges).toEqual([]);
    expect(lobby.live[0]).toMatchObject({ id: sessionId, mode: 'standard', status: 'active', challengeId: challenge.id });
    await expect(bob!.p.api.lobby.accept({ id: challenge.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('only lets the one challenged accept or decline a direct challenge, and only the challenger cancel', async () => {
    const [alice, bob, carol] = await inRoom('1', '2', '3');
    const direct = await alice!.p.api.lobby.challenge({ room: ROOM, to: '2', setup });
    await expect(carol!.p.api.lobby.accept({ id: direct.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(carol!.p.api.lobby.decline({ id: direct.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(bob!.p.api.lobby.cancel({ id: direct.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await bob!.p.api.lobby.decline({ id: direct.id });
    expect(t.services.lobby.section('w:room1').challenges).toEqual([]);

    const open = await alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    await expect(bob!.p.api.lobby.decline({ id: open.id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await alice!.p.api.lobby.cancel({ id: open.id });
    expect(t.services.lobby.section('w:room1').challenges).toEqual([]);
  });

  it('validates the room, the target and the setup, and caps open challenges at three', async () => {
    const outsider = t.signIn('9');
    await expect(outsider.api.lobby.challenge({ room: ROOM, to: null, setup })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const [alice] = await inRoom('1');
    const api = alice!.p.api.lobby;
    await expect(api.challenge({ room: ROOM, to: '1', setup })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(api.challenge({ room: ROOM, to: '9', setup })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const badConfig = { mode: 'standard', config: { timeControl: { initialMs: 1, incrementMs: 0 }, color: 'white' } } as const;
    await expect(api.challenge({ room: ROOM, to: null, setup: badConfig })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    // The test-only mode isn't in the shared types; three seats can't be a challenge.
    const threeSeats = { mode: 'trio', config: { seconds: null, incrementSeconds: 0 } } as unknown as ModeSetup;
    await expect(api.challenge({ room: ROOM, to: null, setup: threeSeats })).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    for (let i = 0; i < 3; i++) await api.challenge({ room: ROOM, to: null, setup });
    await expect(api.challenge({ room: ROOM, to: null, setup })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('drops challenges when the challenger leaves and when the room closes', async () => {
    const [alice, bob] = await inRoom('1', '2');
    await alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    await alice!.leave();
    await tick();
    await sectionWhere(bob!.snapshots, (l) => l.challenges.length === 0);

    // Bob stays online in another room, so only the room closing can drop this one.
    await bob!.p.join({ kind: 'web', code: 'other' });
    const again = await bob!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    await bob!.leave();
    await tick();
    expect(t.services.rooms.get('w:room1')).toBeUndefined();
    expect(t.services.rooms.isOnline('2')).toBe(true);
    const [carol] = await inRoom('3');
    await expect(carol!.p.api.lobby.accept({ id: again.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
