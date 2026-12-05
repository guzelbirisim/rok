import type { SessionView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { modes } from '../modes';
import { ABANDON_MS, RECONNECT_GRACE_MS, type SessionFinishedEvent } from './service';
import { createLiveTestContext, type LiveTestContext, type Player, type TrioConfig, type TrioView, tick, trioMode } from './testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext({ modes: { ...modes, trio: trioMode } });
});

afterEach(() => t.close());

const untimed: TrioConfig = { seconds: null, incrementSeconds: 0 };
const view = (id: string, p?: Player): SessionView => t.services.sessions.view(id, p?.user ?? null);
// The shared view types only know registered modes; the fake mode's view is ours to read.
const trio = (v: SessionView) => v.game as unknown as TrioView;
const lobby = () => t.services.rooms.snapshot('w:room1')?.sections.lobby;

/** Leaves the room for everyone the last `players()` call brought in. */
let leaveAll: () => Promise<void>;

async function players(count = 3) {
  const list: Player[] = [];
  const leaves: (() => Promise<void>)[] = [];
  for (let i = 1; i <= count; i++) {
    const p = t.signIn(String(i), `p${i}`);
    leaves.push((await p.join()).leave);
    list.push(p);
  }
  leaveAll = async () => {
    for (const leave of leaves) await leave();
    await tick();
  };
  return list;
}

function createTable(host: Player, config: TrioConfig = untimed): string {
  return t.services.sessions.createTable(host.user, t.services.rooms.get('w:room1')!, 'trio', config);
}

/** A started game with everyone seated in order a, b, c. */
async function startTrio(config: TrioConfig = untimed, count = 3) {
  const list = await players(count);
  const id = createTable(list[0]!, config);
  for (const [i, p] of list.entries()) {
    if (i === 0) continue;
    await p.api.sessions.sit({ id, seatId: 'abc'[i]! });
    await p.api.sessions.ready({ id, ready: true });
  }
  await list[0]!.api.sessions.start({ id });
  return { list, id };
}

const command = (p: Player, id: string, cmd: object, rev = view(id).rev) => t.services.sessions.command(p.user, id, rev, cmd);

describe('tables', () => {
  it('seats players and lists the table in the room lobby', async () => {
    const [a, b] = await players();
    const outsider = t.signIn('9');
    const id = createTable(a!);
    expect(view(id)).toMatchObject({ status: 'waiting', hostId: '1', game: null, clocks: null });
    expect(view(id).seats.map((s) => [s.id, s.user?.id ?? null, s.ready])).toEqual([
      ['a', '1', true],
      ['b', null, false],
      ['c', null, false],
    ]);
    expect(lobby()).toMatchObject({ tables: [{ id, mode: 'trio', status: 'waiting' }], live: [], challenges: [] });

    await expect(b!.api.sessions.sit({ id, seatId: 'a' })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(b!.api.sessions.sit({ id, seatId: 'z' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(outsider.api.sessions.sit({ id, seatId: 'b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await b!.api.sessions.sit({ id, seatId: 'b' });
    await b!.api.sessions.sit({ id, seatId: 'c' });
    expect(view(id).seats.map((s) => s.user?.id ?? null)).toEqual(['1', null, '2']);
    expect(() => createTable(b!)).toThrow(expect.objectContaining({ code: 'CONFLICT' }));
  });

  it('starts only for the host, with enough players, once everyone is ready', async () => {
    const [a, b] = await players(2);
    const id = createTable(a!);
    await expect(a!.api.sessions.start({ id })).rejects.toMatchObject({ code: 'CONFLICT', message: 'Waiting for more players' });
    await b!.api.sessions.sit({ id, seatId: 'c' });
    await expect(b!.api.sessions.start({ id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(a!.api.sessions.start({ id })).rejects.toMatchObject({ code: 'CONFLICT', message: 'Waiting for everyone to be ready' });
    await b!.api.sessions.ready({ id, ready: true });
    await a!.api.sessions.start({ id });

    const started = view(id, b);
    expect(started).toMatchObject({ status: 'active', yourSeats: ['c'] });
    expect(trio(started)).toMatchObject({ count: 0, turn: 'a', mine: ['c'] });
    expect(lobby()).toMatchObject({ tables: [], live: [{ id, status: 'active', challengeId: null }] });
    await expect(b!.api.sessions.sit({ id, seatId: 'b' })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('passes the host on, closes empty tables, and stands up players who go offline or whose room closes', async () => {
    const [a, b, c] = await players();
    const id = createTable(a!);
    await b!.api.sessions.sit({ id, seatId: 'b' });
    await a!.api.sessions.stand({ id });
    expect(view(id).hostId).toBe('2');
    await b!.api.sessions.leave({ id });
    expect(() => view(id)).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }));

    const second = createTable(c!);
    const away = t.signIn('4');
    const { leave } = await away.join();
    await away.api.sessions.sit({ id: second, seatId: 'b' });
    await leave();
    await tick();
    expect(view(second).seats.map((s) => s.user?.id ?? null)).toEqual(['3', null, null]);

    // Everyone leaves the room: it closes and takes the table with it.
    await leaveAll();
    expect(() => view(second)).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }));
  });
});

describe('commands', () => {
  it('needs the current revision unless the mode says otherwise, and never applies a command twice', async () => {
    const { list, id } = await startTrio();
    const [a, b, c] = list as [Player, Player, Player];
    const spectator = t.signIn('9');
    const rev = view(id).rev;

    command(a, id, { type: 'pass' }, rev);
    expect(() => command(a, id, { type: 'pass' }, rev)).toThrow(expect.objectContaining({ code: 'CONFLICT' }));
    expect(() => command(a, id, { type: 'pass' })).toThrow(expect.objectContaining({ code: 'FORBIDDEN', message: "It's not your turn" }));
    expect(() => command(spectator, id, { type: 'vote' })).toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));
    expect(() => command(b, id, { type: 'dance' })).toThrow(expect.objectContaining({ code: 'BAD_REQUEST' }));

    // Votes ignore the revision.
    command(c, id, { type: 'vote' }, rev);
    command(b, id, { type: 'vote' }, rev);
    expect(trio(view(id))).toMatchObject({ count: 2, turn: 'b' });
  });

  it('runs a clock per seat with increments, and a flag goes to the mode', async () => {
    const finished: SessionFinishedEvent[] = [];
    t.services.events.on('session.finished', (e) => finished.push(e));
    const { list, id } = await startTrio({ seconds: 10, incrementSeconds: 1 });
    const [a] = list as [Player];
    for (const p of list) await p.watch(id);

    t.time.advance(4_000);
    command(a, id, { type: 'pass' });
    expect(view(id).clocks).toEqual({
      a: { remainingMs: 7_000, running: false },
      b: { remainingMs: 10_000, running: true },
      c: { remainingMs: 10_000, running: false },
    });
    t.time.advance(10_000);
    expect(trio(view(id))).toMatchObject({ out: ['b'], turn: 'c' });
    expect(view(id).clocks?.b).toEqual({ remainingMs: 0, running: false });

    t.time.advance(10_000);
    expect(view(id)).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['a'], reason: 'timeout' }, gameIds: [] });
    expect(finished).toEqual([
      expect.objectContaining({
        sessionId: id,
        mode: 'trio',
        seats: [
          { seatId: 'a', team: 'a', user: expect.objectContaining({ id: '1' }) },
          { seatId: 'b', team: 'b', user: expect.objectContaining({ id: '2' }) },
          { seatId: 'c', team: 'c', user: expect.objectContaining({ id: '3' }) },
        ],
      }),
    ]);
  });

  it('fires mode deadlines on time, and a restart does not charge the downtime', async () => {
    const { list, id } = await startTrio();
    command(list[1]!, id, { type: 'timer', ms: 5_000 });
    t.time.advance(4_000);
    command(list[0]!, id, { type: 'pass' });
    await t.restart(60 * 60_000);
    // Frozen while nobody is back.
    t.time.advance(RECONNECT_GRACE_MS);
    expect(trio(view(id)).count).toBe(0);
    t.time.advance(999);
    expect(trio(view(id)).count).toBe(0);
    t.time.advance(1);
    expect(trio(view(id)).count).toBe(100);
  });
});

describe('abandonment', () => {
  it('hands an absent seat to the mode only while an opponent is connected, once per seat', async () => {
    const { list, id } = await startTrio();
    const [a, b, c] = list as [Player, Player, Player];
    const watches = [await a.watch(id), await b.watch(id), await c.watch(id)];
    await watches[2]!.close();
    expect(view(id).seats.map((s) => s.connected)).toEqual([true, true, false]);

    t.time.advance(ABANDON_MS);
    expect(view(id)).toMatchObject({ status: 'active' });
    expect(trio(view(id)).out).toEqual(['c']);

    await watches[1]!.close();
    await watches[0]!.close();
    t.time.advance(2 * ABANDON_MS);
    expect(view(id).status).toBe('active');

    // A coming back makes B's long absence count right away.
    await a.watch(id);
    expect(view(id)).toMatchObject({ status: 'finished', result: { winners: ['a'], reason: 'abandoned' } });
  });
});

describe('rematch', () => {
  it('needs every player and moves everyone one seat along by default', async () => {
    const { list, id } = await startTrio();
    const [a, b, c] = list as [Player, Player, Player];
    command(a, id, { type: 'win' });
    expect(await a.api.sessions.rematch({ id })).toEqual({ nextSessionId: null });
    expect(await b.api.sessions.rematch({ id })).toEqual({ nextSessionId: null });
    const { nextSessionId } = await c.api.sessions.rematch({ id });
    expect(await a.api.sessions.rematch({ id })).toEqual({ nextSessionId });

    const next = view(nextSessionId!);
    expect(next).toMatchObject({ status: 'active', mode: 'trio', previousSessionId: id, roomId: 'w:room1' });
    expect(next.seats.map((s) => s.user?.id)).toEqual(['2', '3', '1']);
  });
});
