import type { SessionResult, SessionView } from '@rok/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modes } from '../modes';
import { createTestContext } from '../testing';
import { sessionHeartbeat } from './schema';
import { ABANDON_MS, HEARTBEAT_MS, IDLE_MS, MAX_ACTIVE_SESSIONS, RECONNECT_GRACE_MS, type SessionFinishedEvent } from './service';
import { createLiveTestContext, type LiveTestContext, type Player, type TrioConfig, type TrioView, trioMode } from './testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext({ modes: { ...modes, trio: trioMode } });
});

afterEach(() => t.close());

const untimed: TrioConfig = { seconds: null, incrementSeconds: 0 };
const view = (id: string): SessionView => t.services.sessions.view(id, null);
// The shared view types only know registered modes; the fake mode's view is ours to read.
const trio = (v: SessionView) => v.game as unknown as TrioView;

/** A trio game started straight away (no table) for the given players, in seat order. */
function startGame(players: Player[], config: TrioConfig = untimed, origin: 'table' | 'tournament' = 'table'): string {
  return t.services.sessions.startMatch({
    mode: 'trio',
    config,
    players: players.map((p) => p.user),
    roomId: null,
    guildId: null,
    origin: origin === 'tournament' ? { kind: 'tournament', tournamentId: 'tour1' } : { kind: 'table' },
  });
}

function finishedEvents(): SessionFinishedEvent[] {
  const seen: SessionFinishedEvent[] = [];
  t.services.events.on('session.finished', (e) => seen.push(e));
  return seen;
}

const twoPlayers = () => [t.signIn('1', 'ann'), t.signIn('2', 'bo')] as const;

describe('adjudicate', () => {
  it('stores the given result once, and later calls return it unchanged', () => {
    const finished = finishedEvents();
    const id = startGame([...twoPlayers()]);
    const forfeit: SessionResult = { kind: 'win', winners: ['b'], reason: 'forfeit' };
    expect(t.services.sessions.adjudicate(id, forfeit)).toEqual(forfeit);
    expect(view(id)).toMatchObject({ status: 'finished', result: forfeit });
    expect(t.services.sessions.adjudicate(id, { kind: 'draw', winners: [], reason: 'forfeit' })).toEqual(forfeit);
    expect(finished.map((e) => e.result)).toEqual([forfeit]);
  });

  it('marks double forfeits aborted', () => {
    const id = startGame([...twoPlayers()]);
    t.services.sessions.adjudicate(id, { kind: 'aborted', winners: [], reason: 'double_forfeit' });
    expect(view(id)).toMatchObject({ status: 'aborted', gameIds: [] });
  });

  it('lets an already-due flag decide first', () => {
    const id = startGame([...twoPlayers()], { seconds: 10, incrementSeconds: 0 });
    // Time passes without the flag timer having fired yet.
    t.time.t += 10_001;
    const stored = t.services.sessions.adjudicate(id, { kind: 'draw', winners: [], reason: 'forfeit' });
    expect(stored).toEqual({ kind: 'win', winners: ['b'], reason: 'timeout' });
    expect(view(id).result).toEqual(stored);
  });

  it('refuses unknown sessions', () => {
    expect(() => t.services.sessions.adjudicate('nope', { kind: 'draw', winners: [], reason: 'x' })).toThrow(
      expect.objectContaining({ code: 'NOT_FOUND' }),
    );
  });
});

describe('presence and overdue abandonment', () => {
  it('still forfeits a player whose absence was already due when they come back', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo]);
    await ann.watch(id);
    const boWatch = await bo.watch(id);
    await boWatch.close();
    // The abandonment timer is late: Bo reconnects before it fires.
    t.time.t += ABANDON_MS + 1;
    await bo.watch(id);
    expect(view(id)).toMatchObject({ status: 'finished', result: { winners: ['a'], reason: 'abandoned' } });
  });

  it('still forfeits when the waiting opponent disconnects after the absence was due', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo]);
    const annWatch = await ann.watch(id);
    const boWatch = await bo.watch(id);
    await boWatch.close();
    t.time.t += ABANDON_MS + 1;
    await annWatch.close();
    expect(view(id)).toMatchObject({ status: 'finished', result: { winners: ['a'], reason: 'abandoned' } });
  });
});

describe('clocks across restarts', () => {
  it('charges thinking time up to a clean shutdown, refunding only the downtime', async () => {
    const id = startGame([...twoPlayers()], { seconds: 60, incrementSeconds: 0 });
    t.time.advance(40_000);
    await t.restart(60 * 60_000);
    // Frozen until the players are back, at most RECONNECT_GRACE_MS, then it ticks again.
    expect(view(id).clocks?.a).toEqual({ remainingMs: 20_000, running: false });
    t.time.advance(RECONNECT_GRACE_MS);
    expect(view(id).clocks?.a).toEqual({ remainingMs: 20_000, running: true });
  });

  it('after a crash, charges thinking time up to the last heartbeat and refunds the rest', async () => {
    const id = startGame([...twoPlayers()], { seconds: 60, incrementSeconds: 0 });
    t.time.advance(HEARTBEAT_MS * 4 + 3_000);
    await t.restart(60 * 60_000, { crash: true });
    // Last beat at 20 s; the 3 s after it went down with the process.
    expect(view(id).clocks?.a).toEqual({ remainingMs: 40_000, running: false });
    t.time.advance(RECONNECT_GRACE_MS);
    expect(view(id).clocks?.a).toEqual({ remainingMs: 40_000, running: true });
  });

  it('after a crash, moves mode timers by the downtime from the last heartbeat', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo]);
    t.services.sessions.command(bo.user, id, view(id).rev, { type: 'timer', ms: 30_000 });
    t.time.advance(HEARTBEAT_MS + 1_000);
    await t.restart(60 * 60_000, { crash: true });
    t.time.advance(RECONNECT_GRACE_MS);
    // 25 s of the timer were left at the last beat.
    t.time.advance(25_000 - 1);
    expect(trio(view(id)).count).toBe(0);
    t.time.advance(1);
    expect(trio(view(id)).count).toBe(100);
  });
});

describe('after a restart', () => {
  const timed: TrioConfig = { seconds: 60, incrementSeconds: 0 };

  it('keeps the game frozen until every player is back', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo], timed);
    t.time.advance(10_000);
    await t.restart(60_000);
    await ann.watch(id);
    t.time.advance(30_000);
    expect(view(id).clocks?.a).toEqual({ remainingMs: 50_000, running: false });
    await bo.watch(id);
    expect(view(id).clocks?.a).toEqual({ remainingMs: 50_000, running: true });
    t.time.advance(5_000);
    expect(view(id).clocks?.a?.remainingMs).toBe(45_000);
  });

  it('takes a move sent with the revision from before the restart', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo], timed);
    const rev = view(id).rev;
    t.time.advance(10_000);
    await t.restart(5_000);
    t.time.advance(3_000);
    t.services.sessions.command(ann.user, id, rev, { type: 'pass' });
    expect(view(id).clocks).toMatchObject({ a: { remainingMs: 50_000, running: false }, b: { remainingMs: 60_000, running: true } });
  });

  it('lets nobody forfeit before the reconnect grace, then counts absence from the restart', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo], { seconds: 300, incrementSeconds: 0 });
    await t.restart(60_000);
    await ann.watch(id);
    t.time.advance(RECONNECT_GRACE_MS - 1);
    expect(view(id).clocks?.a).toEqual({ remainingMs: 300_000, running: false });
    t.time.advance(1);
    expect(view(id).clocks?.a?.running).toBe(true);
    t.time.advance(ABANDON_MS - RECONNECT_GRACE_MS - 1);
    expect(view(id).status).toBe('active');
    t.time.advance(1);
    expect(view(id)).toMatchObject({ status: 'finished', result: { winners: ['a'], reason: 'abandoned' } });
  });

  it('charges nothing for a restart or crash while the game was still frozen', async () => {
    const id = startGame([...twoPlayers()], timed);
    t.time.advance(10_000);
    await t.restart(60_000);
    t.time.advance(20_000);
    await t.restart(60_000);
    t.time.advance(20_000);
    await t.restart(60_000, { crash: true });
    t.time.advance(RECONNECT_GRACE_MS);
    expect(view(id).clocks?.a).toEqual({ remainingMs: 50_000, running: true });
  });
});

describe('idle sessions', () => {
  it('ends a game nobody is watching anymore, but not while someone is', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo]);
    const annWatch = await ann.watch(id);
    const boWatch = await bo.watch(id);
    await boWatch.close();
    t.time.advance(IDLE_MS + ABANDON_MS);
    // Ann is still there, so Bo was abandoned rather than the game idling out.
    expect(view(id).result?.reason).toBe('abandoned');

    const other = startGame([ann, bo]);
    await annWatch.close();
    t.time.advance(IDLE_MS - 1);
    expect(view(other).status).toBe('active');
    t.time.advance(1);
    expect(view(other)).toMatchObject({ status: 'aborted', result: { kind: 'aborted', reason: 'idle' }, gameIds: [] });
  });

  it('lets the mode decide how an idle game ends', async () => {
    const id = startGame([...twoPlayers()]);
    t.time.advance(IDLE_MS);
    // The trio mode has no onIdle, so the engine aborts it; with one, its state would decide.
    expect(view(id)).toMatchObject({ status: 'aborted', result: { reason: 'idle' } });
    expect(trio(view(id)).count).toBe(0);
  });
});

describe('active session cap', () => {
  it(`refuses a game beyond ${MAX_ACTIVE_SESSIONS} at once, except tournament games`, () => {
    const [ann, bo] = twoPlayers();
    for (let i = 0; i < MAX_ACTIVE_SESSIONS; i++) startGame([ann, bo]);
    expect(() => startGame([ann, bo])).toThrow(expect.objectContaining({ code: 'CONFLICT' }));
    expect(startGame([ann, bo], untimed, 'tournament')).toBeTruthy();
  });
});

describe('projection sequence', () => {
  it('grows when presence changes even though rev does not', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo]);
    const before = view(id);
    await ann.watch(id);
    const after = view(id);
    expect(after.rev).toBe(before.rev);
    expect(after.seq).toBeGreaterThan(before.seq);
  });

  it('keeps growing across a restart', async () => {
    const [ann, bo] = twoPlayers();
    const id = startGame([ann, bo]);
    await ann.watch(id);
    const before = view(id).seq;
    await t.restart(1);
    expect(view(id).seq).toBeGreaterThan(before);
  });
});

describe('heartbeat', () => {
  const beatAt = () => t.services.db.select().from(sessionHeartbeat).where(eq(sessionHeartbeat.id, 1)).get()?.at;

  it('beats while running and never after stop', () => {
    t.time.advance(HEARTBEAT_MS);
    const last = t.time.now();
    expect(beatAt()).toBe(last);
    t.services.sessions.stop();
    t.time.advance(HEARTBEAT_MS * 3);
    expect(beatAt()).toBe(last);
  });

  it('stops with a closed test context, before its database closes', async () => {
    vi.useFakeTimers();
    try {
      const ctx = await createTestContext();
      ctx.close();
      // A beat on the closed database would throw "The database connection is not open" here.
      expect(() => vi.advanceTimersByTime(HEARTBEAT_MS * 3)).not.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });
});
