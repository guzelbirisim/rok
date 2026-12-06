import { setTimeout as sleep } from 'node:timers/promises';
import { LOBBY_LIST_MAX, type PublicUser, ROOM_MEMBERS_PREVIEW, STANDINGS_WINDOW } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext, tick } from '../sessions/testing';
import { DeployState } from './deploy';
import { EventBus } from './events';
import { type Room, RoomService, roomTopic } from './rooms';

const ROOM_ID = 'w:room1';
const ROOM: Room = { id: ROOM_ID, ref: { kind: 'web', code: 'room1' }, guildId: null, channelId: null };
const CLASSIC = { timeControl: { initialMs: 180_000, incrementMs: 0 }, color: 'white' } as const;

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

/** `n` people in the room without sockets, as the server sees them. */
function crowd(n: number): PublicUser[] {
  const users: PublicUser[] = [];
  for (let i = 0; i < n; i++) {
    const user = t.signIn(`u${i}`, `Player ${i}`).user;
    t.services.rooms.enter(ROOM, user);
    users.push(user);
  }
  return users;
}

/** How many times the room topic wakes its watchers while `act` runs. */
async function roomWakeups(act: () => Promise<void> | void): Promise<number> {
  const feed = t.services.events.changes(roomTopic(ROOM_ID), undefined);
  let wakes = 0;
  const counting = (async () => {
    for await (const _ of feed) wakes++;
  })();
  await act();
  await tick();
  feed.close();
  await counting;
  return wakes;
}

describe('a crowded room', () => {
  it('sends a small snapshot however many people, games and challenges it has', () => {
    const users = crowd(600);
    for (let g = 0; g < 90; g++) {
      t.services.sessions.startMatch({
        mode: 'standard',
        config: CLASSIC,
        players: [users[2 * g]!, users[2 * g + 1]!],
        roomId: ROOM_ID,
        guildId: null,
        origin: { kind: 'table' },
      });
    }
    for (let i = 200; i < 230; i++) t.services.lobby.challenge(users[i]!, ROOM, null, { mode: 'standard', config: CLASSIC });
    const snapshot = t.services.rooms.snapshotFor(ROOM_ID, users[500]!.id)!;
    expect(snapshot.memberCount).toBe(600);
    expect(snapshot.members).toHaveLength(ROOM_MEMBERS_PREVIEW);
    expect(snapshot.sections.lobby?.live).toHaveLength(LOBBY_LIST_MAX.live);
    expect(snapshot.sections.lobby?.counts).toEqual({ openChallenges: 30, tables: 0, live: 90 });
    expect(JSON.stringify(snapshot).length).toBeLessThan(12_000);
    // A player sees their own game even when it isn't among the newest.
    expect(t.services.rooms.snapshotFor(ROOM_ID, users[0]!.id)?.sections.lobby?.live[0]?.seats.map((s) => s.user?.id)).toEqual([
      users[0]!.id,
      users[1]!.id,
    ]);
  });

  it('keeps direct challenges between the two people involved', () => {
    const [ann, bo, cy] = crowd(3);
    t.services.lobby.challenge(ann!, ROOM, bo!.id, { mode: 'standard', config: CLASSIC });
    const challenges = (viewer: PublicUser) => t.services.rooms.snapshotFor(ROOM_ID, viewer.id)?.sections.lobby?.challenges ?? [];
    expect(challenges(ann!)).toHaveLength(1);
    expect(challenges(bo!)).toHaveLength(1);
    expect(challenges(cy!)).toEqual([]);
  });

  it('does not wake the room on moves, only when a game starts or ends', async () => {
    const [ann, bo] = crowd(300);
    let id = '';
    expect(
      await roomWakeups(() => {
        id = t.services.sessions.startMatch({
          mode: 'standard',
          config: CLASSIC,
          players: [ann!, bo!],
          roomId: ROOM_ID,
          guildId: null,
          origin: { kind: 'table' },
        });
      }),
    ).toBeGreaterThan(0);
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6'];
    expect(
      await roomWakeups(() => {
        for (const [ply, uci] of moves.entries()) {
          const mover = ply % 2 === 0 ? ann! : bo!;
          t.services.sessions.command(mover, id, t.services.sessions.view(id, mover).rev, { type: 'move', uci, ply });
        }
      }),
    ).toBe(0);
  });
});

describe('room snapshot throttling', () => {
  it('tells watchers at once after a quiet spell, then gathers changes into one per interval', async () => {
    const events = new EventBus();
    const deploy = new DeployState({ events, time: t.time, version: 'test' });
    const rooms = new RoomService(t.base.discord, events, deploy, 0, () => 60);
    const feed = events.changes(roomTopic(ROOM_ID), undefined);
    let wakes = 0;
    const counting = (async () => {
      for await (const _ of feed) wakes++;
    })();
    rooms.enter(ROOM, t.signIn('a').user);
    await tick();
    expect(wakes).toBe(1);
    for (let i = 0; i < 20; i++) rooms.enter(ROOM, t.signIn(`b${i}`).user);
    await tick();
    expect(wakes).toBe(1);
    // The snapshot is current at once; only the telling waits.
    expect(rooms.snapshot(ROOM_ID)?.memberCount).toBe(21);
    await sleep(80);
    expect(wakes).toBe(2);
    feed.close();
    await counting;
    deploy.stop();
  });
});

describe('the people list', () => {
  it('pins the people that matter to you, then pages the rest by filter and name', () => {
    const users = crowd(120);
    const me = users[0]!;
    t.services.lobby.challenge(users[7]!, ROOM, me.id, { mode: 'standard', config: CLASSIC });
    t.services.sessions.startMatch({
      mode: 'standard',
      config: CLASSIC,
      players: [users[10]!, users[11]!],
      roomId: ROOM_ID,
      guildId: null,
      origin: { kind: 'table' },
    });
    const page = t.services.lobby.peoplePage(ROOM_ID, me, { filter: 'free', query: '', limit: 30 }, new Set([users[50]!.id]));
    expect(page.pinned.map((p) => [p.user.id, p.note])).toEqual([
      [users[7]!.id, 'challengedYou'],
      [users[50]!.id, 'recent'],
    ]);
    expect(page.rows).toHaveLength(30);
    expect(page.rows.every((r) => r.status.kind === 'free')).toBe(true);
    expect(page.counts).toEqual({ free: 117, playing: 2, all: 119 });
    expect(page.matching).toBe(115);

    const search = t.services.lobby.peoplePage(ROOM_ID, me, { filter: 'all', query: 'player 11', limit: 30 }, new Set());
    expect(search.rows.map((r) => [r.user.id, r.status])).toEqual([
      [users[11]!.id, { kind: 'playing', mode: 'standard' }],
      ...users.slice(110, 120).map((u) => [u.id, { kind: 'free' }]),
    ]);
    // A search narrows the pins too: Player 7 challenged me but isn't what I typed.
    expect(search.pinned).toEqual([]);
    expect(
      t.services.lobby.peoplePage(ROOM_ID, me, { filter: 'all', query: 'player 7', limit: 30 }, new Set()).pinned.map((p) => p.user.id),
    ).toEqual([users[7]!.id]);
  });
});

describe('a big arena', () => {
  it('sends the top of the standings plus your own row, and pages the rest', () => {
    const users = crowd(80);
    const id = t.services.tournaments.create(users[0]!, ROOM, {
      format: 'arena',
      room: ROOM.ref,
      timeControl: CLASSIC.timeControl,
      durationMinutes: 30,
      startDelayMinutes: 10,
    });
    for (const u of users.slice(1)) t.services.tournaments.join(u, id);
    const last = users[79]!;
    const view = t.services.tournaments.view(id, last);
    expect(view.playerCount).toBe(80);
    expect(view.standings.slice(0, STANDINGS_WINDOW).map((r) => r.rank)).toEqual([...Array(STANDINGS_WINDOW).keys()].map((i) => i + 1));
    expect(view.standings.slice(STANDINGS_WINDOW).map((r) => r.rank)).toEqual([78, 79, 80]);
    expect(view.standings.at(-1)?.user.id).toBe(last.id);
    expect(t.services.tournaments.standingsPage(id, 0, 10, 'player 7')).toMatchObject({ total: 11 });

    const [summary] = t.services.rooms.snapshotFor(ROOM_ID, last.id)?.sections.tournaments ?? [];
    expect(summary).toMatchObject({ playerCount: 80, joined: true });
    expect(summary?.players).toHaveLength(5);
  });
});

describe('Discord instance lookups', () => {
  it('share one call among everyone launching into an instance at once', async () => {
    let calls = 0;
    const lookup = t.base.discord.getActivityInstance.bind(t.base.discord);
    t.base.discord.getActivityInstance = async (instanceId) => {
      calls++;
      await tick();
      return lookup(instanceId);
    };
    const ids = Array.from({ length: 100 }, (_, i) => `p${i}`);
    t.base.discord.addInstance('big', ids, { guildId: 'g1', channelId: 'c1' });
    const rooms = await Promise.all(ids.map((id) => t.services.rooms.resolve(t.signIn(id).user, { kind: 'discord', instanceId: 'big' })));
    expect(rooms.every((r) => r.guildId === 'g1')).toBe(true);
    expect(calls).toBe(1);
  });
});
