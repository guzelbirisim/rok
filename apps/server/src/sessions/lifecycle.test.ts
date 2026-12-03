import type { SessionResult, SessionView } from '@chessdc/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { modes } from '../modes';
import { ABANDON_MS, IDLE_MS, MAX_ACTIVE_SESSIONS, type SessionFinishedEvent } from './service';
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

describe('clock checkpoints', () => {
  it('charges thinking time up to a clean shutdown, refunding only the downtime', async () => {
    const id = startGame([...twoPlayers()], { seconds: 60, incrementSeconds: 0 });
    t.time.advance(40_000);
    await t.restart(60 * 60_000);
    expect(view(id).clocks?.a).toEqual({ remainingMs: 20_000, running: true });
  });

  it('bounds the refund after a crash by the periodic checkpoint', async () => {
    const id = startGame([...twoPlayers()], { seconds: 60, incrementSeconds: 0 });
    t.time.advance(20_000);
    await t.restart(60 * 60_000, { crash: true });
    // Saved at 15 s; the 5 s after it went down with the process.
    expect(view(id).clocks?.a).toEqual({ remainingMs: 45_000, running: true });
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
