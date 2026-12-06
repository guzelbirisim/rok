import { CHALLENGE_TTL_MS, type ModeSetup, type RoomSnapshot } from '@rok/shared';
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
    expect(t.services.rooms.snapshot('w:room1', '1')!.sections.lobby!.challenges).toEqual([]);

    const open = await alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    await expect(bob!.p.api.lobby.decline({ id: open.id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await alice!.p.api.lobby.cancel({ id: open.id });
    expect(t.services.rooms.snapshot('w:room1', '1')!.sections.lobby!.challenges).toEqual([]);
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

describe('challenge expiry and games in progress', () => {
  const lobbyOf = () => t.services.rooms.snapshot('w:room1', '1')!.sections.lobby!;

  it('expires a challenge after CHALLENGE_TTL_MS, for every client and for a late accept', async () => {
    const [alice, bob] = await inRoom('1', '2');
    const c = await alice!.p.api.lobby.challenge({ room: ROOM, to: '2', setup });
    expect(c.expiresAt).toBe(c.createdAt + CHALLENGE_TTL_MS);
    t.time.advance(CHALLENGE_TTL_MS - 1);
    expect(lobbyOf().challenges).toHaveLength(1);
    t.time.advance(1);
    await sectionWhere(bob!.snapshots, (l) => l.challenges.length === 0);
    await expect(bob!.p.api.lobby.accept({ id: c.id })).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'This challenge expired.' });
    // Much later the id is simply unknown.
    t.time.advance(CHALLENGE_TTL_MS);
    await expect(bob!.p.api.lobby.accept({ id: c.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(t.services.sessions.playingNow('2')).toBe(false);
  });

  it('refuses a cancelled challenge', async () => {
    const [alice, bob] = await inRoom('1', '2');
    const c = await alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    await alice!.p.api.lobby.cancel({ id: c.id });
    await expect(bob!.p.api.lobby.accept({ id: c.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'That challenge is no longer open.',
    });
  });

  it('withdraws a challenger’s challenges once they start a game, and that game is never touched', async () => {
    const [alice, bob, carol] = await inRoom('1', '2', '3');
    const mine = await alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    const toBob = await alice!.p.api.lobby.challenge({ room: ROOM, to: '2', setup });
    const fromCarol = await carol!.p.api.lobby.challenge({ room: ROOM, to: '1', setup });
    const { sessionId } = await alice!.p.api.lobby.accept({ id: fromCarol.id });

    await sectionWhere(bob!.snapshots, (l) => l.challenges.length === 0);
    await expect(bob!.p.api.lobby.accept({ id: mine.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(bob!.p.api.lobby.accept({ id: toBob.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Finish your game first.',
    });
    expect(t.services.sessions.view(sessionId, null).status).toBe('active');
  });

  it('refuses an accept or a direct challenge while the other one is playing', async () => {
    const [alice, bob, carol, dan] = await inRoom('1', '2', '3', '4');
    const open = await alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    const bobVsCarol = await carol!.p.api.lobby.challenge({ room: ROOM, to: '2', setup });
    const { sessionId } = await bob!.p.api.lobby.accept({ id: bobVsCarol.id });

    await expect(bob!.p.api.lobby.accept({ id: open.id })).rejects.toMatchObject({ code: 'CONFLICT', message: 'Finish your game first.' });
    await expect(dan!.p.api.lobby.challenge({ room: ROOM, to: '2', setup })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'p2 is in a game right now.',
    });
    expect(t.services.sessions.view(sessionId, null).status).toBe('active');
    expect(lobbyOf().challenges.map((c) => c.id)).toEqual([open.id]);

    // Once that game is over, Bob is free again.
    await bob!.p.api.sessions.command({ id: sessionId, rev: 1, command: { type: 'resign' } });
    await expect(bob!.p.api.lobby.accept({ id: open.id })).resolves.toMatchObject({ sessionId: expect.any(String) });
  });

  it('refuses a challenge whose challenger left the room but is still online elsewhere', async () => {
    const [alice, bob] = await inRoom('1', '2');
    const c = await alice!.p.api.lobby.challenge({ room: ROOM, to: null, setup });
    await alice!.p.join({ kind: 'web', code: 'other' });
    await alice!.leave();
    await expect(bob!.p.api.lobby.accept({ id: c.id })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: "p1 isn't in the room right now.",
    });
  });
});

describe('tables and games in progress', () => {
  const table: ModeSetup = { mode: 'standard', config: { timeControl: null, color: 'white' } };

  it('stands a player up from their table when they start a game, and keeps players in a game away from tables', async () => {
    const [alice, bob, carol] = await inRoom('1', '2', '3');
    await alice!.p.api.sessions.create({ room: ROOM, setup: table });
    const c = await bob!.p.api.lobby.challenge({ room: ROOM, to: '1', setup });
    await alice!.p.api.lobby.accept({ id: c.id });

    // Alice was the only one at the table, so it closed.
    expect(t.services.sessions.summaries('w:room1').filter((s) => s.status === 'waiting')).toEqual([]);
    await expect(alice!.p.api.sessions.create({ room: ROOM, setup: table })).rejects.toMatchObject({ code: 'CONFLICT' });
    const { id: carolTable } = await carol!.p.api.sessions.create({ room: ROOM, setup: table });
    await expect(bob!.p.api.sessions.sit({ id: carolTable, seatId: 'black' })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Finish your game first.',
    });
  });
});
