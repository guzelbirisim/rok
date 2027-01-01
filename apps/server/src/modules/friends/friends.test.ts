import { createHash } from 'node:crypto';
import { CHALLENGE_TTL_MS, type RoomRef } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PRESENCE_GRACE_MS } from '../../platform/presence';
import { createLiveTestContext, type LiveTestContext, type Player } from '../../sessions/testing';
import { playerWarnings } from '../safety/schema';

let t: LiveTestContext;
let alice: Player;
let bob: Player;

beforeEach(async () => {
  t = await createLiveTestContext();
  alice = t.signIn('1', 'alice');
  bob = t.signIn('2', 'bob');
});
afterEach(() => t.close());

const setup = { mode: 'standard' as const, config: { timeControl: null, color: 'white' as const } };
const friends = (p: Player, ids: string[] | null) => t.services.friends.view(p.id, t.services.friends.circle(p.id, ids));
const server = (n: number): RoomRef => ({ kind: 'discord', instanceId: `inst-${n}` });

describe('friends in other servers', () => {
  it('shows who is online and starts a game between two servers', async () => {
    for (const n of [1, 2]) t.base.discord.addInstance(`inst-${n}`, [String(n)], { guildId: `g${n}` });
    await alice.join(server(1));
    await bob.join(server(2));
    await alice.online();
    expect(friends(alice, ['2']).rows).toMatchObject([{ status: { kind: 'offline' }, canChallenge: false }]);
    await bob.online();
    expect(friends(alice, ['2', '404'])).toMatchObject({ online: 1, rows: [{ user: { name: 'bob' }, canChallenge: true }] });

    const invite = await alice.api.friends.invite({ to: '2', setup });
    expect(t.services.hub.view('2').invites).toMatchObject([{ id: invite.id, from: { name: 'alice' } }]);
    const { sessionId } = await bob.api.friends.accept({ id: invite.id });
    expect(t.services.sessions.view(sessionId, null).roomId).toBeNull();
    for (const p of [alice, bob]) expect(t.services.hub.view(p.id)).toMatchObject({ sessionId, invites: [] });
    expect(friends(alice, ['2']).rows[0]?.status).toEqual({ kind: 'playing', mode: 'standard', sessionId });
  });

  it('looks friends up by a short hash, without learning who was asked about', async () => {
    const prefix = createHash('sha256').update('2').digest('hex').slice(0, 4);
    expect(await alice.api.friends.lookup({ prefixes: [prefix, '0000'] })).toContain('2');
    // Someone who starts playing later is found too.
    const late = createHash('sha256').update('77').digest('hex').slice(0, 4);
    expect(await alice.api.friends.lookup({ prefixes: [late] })).not.toContain('77');
    t.signIn('77');
    expect(await alice.api.friends.lookup({ prefixes: [late] })).toContain('77');
  });

  it('lets nobody go through everyone on Rok', async () => {
    const list = (n: number, from = 0) => Array.from({ length: n }, (_, i) => (from + i).toString(16).padStart(4, '0'));
    await alice.api.friends.lookup({ prefixes: list(1_000) });
    // The same friends again are free, and so is a small change to the list.
    await alice.api.friends.lookup({ prefixes: list(1_000, 50) });
    await expect(alice.api.friends.lookup({ prefixes: list(1_000, 1_000) })).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    const board = (ids: string[]) => alice.api.friends.board({ ids, pool: 'blitz' });
    await board(list(1_000));
    await board(list(1_000));
    await expect(board(list(1_000, 1_000))).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    const watch = await alice.api.friends.watch({ ids: list(1_000, 1_000) });
    await expect(watch[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    await bob.api.friends.lookup({ prefixes: list(1_000, 1_000) });
  });

  it('lists people you played with for null', async () => {
    await alice.online();
    await bob.online();
    expect(friends(alice, null).rows).toEqual([]);
    const { id } = await alice.api.friends.invite({ to: '2', setup });
    const { sessionId } = await bob.api.friends.accept({ id });
    await alice.api.sessions.command({
      id: sessionId,
      rev: t.services.sessions.view(sessionId, null).rev,
      command: { type: 'move', uci: 'e2e4', ply: 0 },
    });
    await alice.api.sessions.command({
      id: sessionId,
      rev: t.services.sessions.view(sessionId, null).rev,
      command: { type: 'resign' },
    });
    expect(friends(alice, null).rows.map((r) => r.user.name)).toEqual(['bob']);
  });
});

describe('challenges without a room', () => {
  it('ends when it is declined, taken back, expires or someone goes offline', async () => {
    await alice.online();
    const { leave } = await bob.online();
    const send = () => alice.api.friends.invite({ to: '2', setup });
    const left = () => t.services.friends.invitesOf('1').length;
    await bob.api.friends.close({ id: (await send()).id });
    expect(left()).toBe(0);
    await alice.api.friends.close({ id: (await send()).id });
    expect(left()).toBe(0);
    const late = await send();
    await expect(send()).rejects.toMatchObject({ code: 'CONFLICT' });
    t.time.advance(CHALLENGE_TTL_MS);
    await expect(bob.api.friends.accept({ id: late.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await send();
    await leave();
    t.time.advance(PRESENCE_GRACE_MS);
    expect(left()).toBe(0);
    await expect(send()).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('keeps suspended players and blocks out of challenges, rematches and lists already open', async () => {
    const boss = t.signIn('99', 'boss');
    await alice.online();
    await bob.online();
    const circle = t.services.friends.circle('1', ['2']);
    const { id } = await alice.api.friends.invite({ to: '2', setup });
    const { sessionId } = await bob.api.friends.accept({ id });
    await bob.api.sessions.command({
      id: sessionId,
      rev: t.services.sessions.view(sessionId, null).rev,
      command: { type: 'abort' },
    });
    await alice.api.sessions.rematch({ id: sessionId });
    await boss.api.maintain.suspend({ userId: '2', days: 7, reason: 'engine' });
    await expect(bob.api.sessions.rematch({ id: sessionId })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(alice.api.sessions.rematch({ id: sessionId })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(alice.api.friends.invite({ to: '2', setup })).rejects.toThrow("bob can't be challenged right now.");
    expect(friends(alice, ['2']).rows).toMatchObject([{ status: { kind: 'online' }, canChallenge: false }]);

    await boss.api.maintain.lift({ userId: '2' });
    await alice.api.safety.block({ userId: '2' });
    await expect(bob.api.sessions.rematch({ id: sessionId })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(t.services.friends.view('1', circle).rows).toEqual([]);
  });

  it('never starts a rematch for someone who is in another game by now', async () => {
    const carol = t.signIn('3', 'carol');
    for (const p of [alice, bob, carol]) await p.online();
    const abort = (p: Player, id: string) =>
      p.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command: { type: 'abort' } });
    const { sessionId: first } = await bob.api.friends.accept({ id: (await alice.api.friends.invite({ to: '2', setup })).id });
    await abort(bob, first);
    await alice.api.sessions.rematch({ id: first });
    const { sessionId: second } = await carol.api.friends.accept({ id: (await alice.api.friends.invite({ to: '3', setup })).id });
    await expect(bob.api.sessions.rematch({ id: first })).rejects.toThrow('alice is in a game right now.');
    await expect(alice.api.sessions.rematch({ id: first })).rejects.toThrow('Finish your game first.');
    expect(t.services.sessions.playing('1')?.sessionId).toBe(second);
    await abort(alice, second);
    expect((await bob.api.sessions.rematch({ id: first })).nextSessionId).not.toBeNull();
  });

  it('respects hidden status, no challenges and blocks with the same answer', async () => {
    await alice.online();
    await bob.online();
    const send = () => alice.api.friends.invite({ to: '2', setup });
    await bob.api.hub.setPrefs({ noInvites: true });
    expect(friends(alice, ['2']).rows).toMatchObject([{ status: { kind: 'online' }, canChallenge: false }]);
    await expect(send()).rejects.toThrow("bob can't be challenged right now.");
    await bob.api.hub.setPrefs({ noInvites: false, hideOnline: true });
    expect(friends(alice, ['2']).online).toBe(0);
    await expect(send()).rejects.toThrow("bob can't be challenged right now.");
    await bob.api.hub.setPrefs({ hideOnline: false });
    const open = await send();
    await bob.api.safety.block({ userId: '1' });
    await expect(bob.api.friends.accept({ id: open.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(send()).rejects.toThrow("bob can't be challenged right now.");
    expect(friends(alice, ['2']).rows).toEqual([]);
    // In a shared room too.
    await alice.join();
    await bob.join();
    await expect(alice.api.lobby.challenge({ room: { kind: 'web', code: 'room1' }, to: '2', setup })).rejects.toThrow(
      "bob can't be challenged right now.",
    );
  });
});

describe('reports', () => {
  it('can end in a warning: shown to that player until read, and kept for the next report', async () => {
    const maintainer = t.signIn('99', 'boss');
    const report = { userId: '2', reason: 'quitting' as const, gameId: null, block: false };
    await alice.api.safety.report(report);
    await expect(alice.api.maintain.warn({ userId: '2', reason: 'quitting' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await maintainer.api.maintain.warn({ userId: '2', reason: 'quitting' });
    expect((await maintainer.api.maintain.overview()).reported).toEqual([]);
    const { warning, suspension } = t.services.hub.view('2');
    expect(warning).toMatchObject({ reason: 'quitting' });
    expect(suspension).toBeNull();
    expect(t.services.hub.view('1').warning).toBeNull();
    // Only the warned player can mark it read.
    await alice.api.safety.seenWarning({ id: warning!.id });
    expect(t.services.hub.view('2').warning).not.toBeNull();
    await bob.api.safety.seenWarning({ id: warning!.id });
    expect(t.services.hub.view('2').warning).toBeNull();

    await alice.api.safety.report(report);
    expect((await maintainer.api.maintain.overview()).reported).toMatchObject([{ warnings: [{ reason: 'quitting' }] }]);
    // A year later the daily clean-up forgets it.
    t.services.db
      .update(playerWarnings)
      .set({ createdAt: t.time.now() - 366 * 86_400_000 })
      .run();
    t.time.advance(86_400_000);
    expect((await maintainer.api.maintain.overview()).reported).toMatchObject([{ warnings: [] }]);
  });

  it('reach maintainers once per reason, and close when dealt with', async () => {
    const maintainer = t.signIn('99', 'boss');
    const report = { userId: '2', reason: 'stalling' as const, gameId: null, block: true };
    await alice.api.safety.report(report);
    await alice.api.safety.report(report);
    await expect(alice.api.safety.report({ ...report, userId: '1' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect((await alice.api.safety.blocked()).map((u) => u.name)).toEqual(['bob']);
    await expect(alice.api.maintain.overview()).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const { reported } = await maintainer.api.maintain.overview();
    expect(reported).toMatchObject([{ user: { name: 'bob' }, reports: [{ reason: 'stalling', by: { name: 'alice' } }] }]);
    await maintainer.api.maintain.suspend({ userId: '2', days: null, reason: 'stalling' });
    const after = await maintainer.api.maintain.overview();
    expect(after).toMatchObject({ reported: [], suspended: [{ user: { name: 'bob' }, suspension: { until: null } }] });
    await expect(maintainer.api.maintain.suspend({ userId: '99', days: 1, reason: 'name' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await maintainer.api.maintain.lift({ userId: '2' });
    expect((await maintainer.api.maintain.overview()).suspended).toEqual([]);
  });
});
