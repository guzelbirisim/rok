import { START_FEN } from '@rok/rules';
import type { PlayerInfo } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import type { NewGameRecord } from '../games/service';

const NOW = Date.UTC(2026, 11, 3);
const DAY = 24 * 60 * 60_000;

let t: TestContext;
let alice: TestUser;
let bob: TestUser;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  t = await createTestContext();
  alice = t.signIn('1', 'alice');
  bob = t.signIn('2', 'bob');
});

afterEach(() => {
  vi.useRealTimers();
  t.close();
});

const me = (u: TestUser): PlayerInfo => ({ kind: 'user', user: u.user });

function record(over: Partial<NewGameRecord>): void {
  t.services.games.record({
    mode: 'standard',
    origin: 'live',
    white: me(alice),
    black: me(bob),
    timeControl: null,
    initialFen: START_FEN,
    moves: [],
    moveTimes: null,
    result: '1-0',
    termination: 'resign',
    source: null,
    sessionId: null,
    guildId: null,
    createdAt: NOW - DAY,
    endedAt: NOW - DAY,
    ...over,
  });
}

describe('profile summary', () => {
  it('counts results against people and the computer separately', async () => {
    record({});
    record({ white: me(bob), black: me(alice), result: '0-1', endedAt: NOW - 10 * DAY });
    record({ result: '1/2-1/2', termination: 'agreement', endedAt: NOW - 40 * DAY });
    record({ result: null, termination: 'aborted' });
    record({ origin: 'computer', black: { kind: 'ai', level: 3 }, result: '0-1', ownerId: '1' });
    record({ origin: 'computer', white: { kind: 'ai', level: 3 }, black: me(alice), result: '0-1', ownerId: '1' });
    // An imported game between strangers only counts as activity.
    record({
      origin: 'import',
      white: { kind: 'external', name: 'x' },
      black: { kind: 'external', name: 'y' },
      ownerId: '1',
      endedAt: NOW - 2 * DAY,
    });
    record({ white: { kind: 'team', name: 'Team A', members: [alice.user] }, black: me(bob), result: '0-1', endedAt: NOW });

    expect(await t.anon.profile.summary({ userId: '1' })).toEqual({
      user: alice.user,
      chesscom: null,
      vsPeople: { games: 4, wins: 2, losses: 1, draws: 1 },
      vsPeopleHere: null,
      vsComputer: { games: 2, wins: 1, losses: 1, draws: 0 },
      activity: { total: 8, last7Days: 6, last30Days: 7, lastPlayedAt: NOW },
    });
    expect((await t.anon.profile.summary({ userId: '2' })).vsPeople).toEqual({ games: 4, wins: 1, losses: 2, draws: 1 });
  });

  it('counts games against people in the Discord server the viewer is in', async () => {
    record({ guildId: 'g1' });
    record({ guildId: 'g1', result: '0-1' });
    record({ guildId: 'g2' });
    record({});
    t.discord.addInstance('inst-1', ['2'], { guildId: 'g1' });
    const room = await t.services.rooms.resolve(bob.user, { kind: 'discord', instanceId: 'inst-1' });
    t.services.rooms.enter(room, bob.user);
    expect(await bob.api.profile.summary({ userId: '1' })).toMatchObject({
      vsPeople: { games: 4, wins: 3, losses: 1 },
      vsPeopleHere: { games: 2, wins: 1, losses: 1, draws: 0 },
    });
    // Alice is not in a server right now.
    expect((await alice.api.profile.summary({ userId: '1' })).vsPeopleHere).toBeNull();
  });

  it('starts empty for new users and 404s for unknown ones', async () => {
    expect(await bob.api.profile.summary({ userId: '2' })).toMatchObject({
      vsPeople: { games: 0, wins: 0, losses: 0, draws: 0 },
      activity: { total: 0, last7Days: 0, last30Days: 0, lastPlayedAt: null },
    });
    await expect(t.anon.profile.summary({ userId: 'nobody' })).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'User not found' });
  });
});
