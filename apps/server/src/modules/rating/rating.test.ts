import { START_FEN } from '@rok/rules';
import type { GameMeta, PlayerInfo } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import type { NewGameRecord } from '../games/service';
import { helpWeight } from './service';

let t: TestContext;
let alice: TestUser;
let bob: TestUser;
let at = 0;

beforeEach(async () => {
  t = await createTestContext();
  alice = t.signIn('1', 'alice');
  bob = t.signIn('2', 'bob');
  at = Date.UTC(2026, 11, 1);
});

afterEach(() => t.close());

const user = (u: TestUser): PlayerInfo => ({ kind: 'user', user: u.user });
const ai = (level: number): PlayerInfo => ({ kind: 'ai', level });
// Twelve plies of a normal opening: long enough to count.
const MOVES = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d4', 'e5d4', 'c3d4', 'c5b4'];
const CLEAN: GameMeta = { assists: { white: { hints: 0, takebacks: 0 } } };

function record(over: Partial<NewGameRecord>): void {
  at += 60_000;
  t.services.games.record({
    mode: 'standard',
    origin: 'computer',
    white: user(alice),
    black: ai(4),
    timeControl: null,
    initialFen: START_FEN,
    moves: MOVES,
    moveTimes: null,
    result: '1-0',
    termination: 'resign',
    source: null,
    sessionId: null,
    guildId: null,
    createdAt: at,
    endedAt: at,
    meta: CLEAN,
    ownerId: over.origin === 'live' ? null : alice.user.id,
    ...over,
  });
}

/** Alice wins and loses around levels 4 and 5: about 1000. */
function playAround1000(who: TestUser = alice): void {
  const white = user(who);
  const owner = { ownerId: who.user.id };
  record({ ...owner, white, black: ai(4), result: '1-0' });
  record({ ...owner, white, black: ai(4), result: '1-0' });
  record({ ...owner, white, black: ai(5), result: '0-1' });
  record({ ...owner, white, black: ai(4), result: '1-0' });
  record({ ...owner, white, black: ai(5), result: '1/2-1/2' });
}

describe('estimated rating', () => {
  it('needs five counted games and is only ever your own', async () => {
    expect(await alice.api.rating.estimate()).toEqual({ status: 'building', counted: 0, skipped: 0, needed: 5 });
    record({});
    record({ white: ai(4), black: user(alice), result: '1-0' });
    expect(await alice.api.rating.estimate()).toEqual({ status: 'building', counted: 2, skipped: 0, needed: 3 });
    await expect(t.anon.rating.estimate()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('shows a range between the levels you beat and lose to, and the level to play next', async () => {
    playAround1000();
    const view = await alice.api.rating.estimate();
    expect(view).toMatchObject({ status: 'ready', counted: 5, skipped: 0, trend: null });
    if (view.status !== 'ready') return;
    expect(view.low).toBeGreaterThanOrEqual(800);
    expect(view.high).toBeLessThanOrEqual(1400);
    expect(view.low).toBeLessThan(view.rating);
    expect(view.high).toBeGreaterThan(view.rating);
    expect([4, 5]).toContain(view.nextLevel);
  });

  it('skips games with takebacks or 3+ hints, and counts older saves without help info half', async () => {
    playAround1000();
    record({ meta: { assists: { white: { hints: 0, takebacks: 1 } } } });
    record({ meta: { assists: { white: { hints: 3, takebacks: 0 } } } });
    expect(await alice.api.rating.estimate()).toMatchObject({ status: 'ready', counted: 5, skipped: 2 });

    const carol = t.signIn('3', 'carol');
    for (let i = 0; i < 5; i++) record({ white: user(carol), ownerId: carol.user.id, meta: null });
    expect(await carol.api.rating.estimate()).toMatchObject({ status: 'building', counted: 5, needed: 3 });
  });

  it('leaves out the Daily quest, other modes, short games and set-up positions', async () => {
    record({ origin: 'daily' });
    record({ mode: 'handbrain' });
    record({ moves: MOVES.slice(0, 6) });
    record({ initialFen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1' });
    record({ result: null, termination: 'aborted' });
    expect(await alice.api.rating.estimate()).toMatchObject({ status: 'building', counted: 0 });
  });

  it('counts games against a friend only once the friend has computer games', async () => {
    playAround1000();
    record({ origin: 'live', white: user(alice), black: user(bob), result: '0-1', meta: null });
    expect(await alice.api.rating.estimate()).toMatchObject({ counted: 5 });

    playAround1000(bob);
    expect(await alice.api.rating.estimate()).toMatchObject({ counted: 6 });
  });

  it('stores the help a computer game used with the save', async () => {
    const { id } = await alice.api.games.save({
      origin: 'computer',
      pgn: '[Result "0-1"]\n\n1. e4 e5 0-1',
      white: { kind: 'ai', level: 2 },
      black: { kind: 'me' },
      termination: 'resign',
      assists: { hints: 2, takebacks: 1 },
    });
    expect(t.services.games.get(id)?.meta).toEqual({ assists: { black: { hints: 2, takebacks: 1 } } });
  });
});

describe('help weight', () => {
  it('reads takebacks from either side and hints from your own', () => {
    const live = (white: number, black: number, hints = 0) =>
      ({ origin: 'live', meta: { assists: { white: { hints, takebacks: white }, black: { hints: 0, takebacks: black } } } }) as const;
    expect(helpWeight(live(0, 0), 'white')).toBe(1);
    expect(helpWeight(live(0, 1), 'white')).toBe(0);
    expect(helpWeight(live(0, 0, 1), 'white')).toBe(0.5);
    expect(helpWeight(live(0, 0, 2), 'black')).toBe(1);
    expect(helpWeight({ origin: 'live', meta: null }, 'white')).toBe(1);
    expect(helpWeight({ origin: 'computer', meta: null }, 'white')).toBe(0.5);
  });
});
