import { CHAOS_QUEUE_COUNTDOWN_MS, type ChaosQueueSetup, type ChaosQueueView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM, tick } from '../../sessions/testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

const SETUP: ChaosQueueSetup = { mutators: { variant: 'atomic', guests: false, fog: false, draft: false }, timeControl: null };

const queue = (): ChaosQueueView | null | undefined => t.services.rooms.snapshot('w:room1')?.sections.chaosQueue;
const names = (users: { name: string }[] | undefined) => users?.map((u) => u.name);

type RoomPlayer = Player & { leaveRoom: () => Promise<void> };

async function players<const N extends readonly string[]>(...list: N): Promise<{ [K in keyof N]: RoomPlayer }> {
  const out: RoomPlayer[] = [];
  for (const [i, name] of list.entries()) {
    const p = t.signIn(String(i + 1), name);
    const { leave } = await p.join();
    out.push(Object.assign(p, { leaveRoom: leave }));
  }
  return out as { [K in keyof N]: RoomPlayer };
}

/** The queue's live duel: its session id and the seat → player name. */
function duel() {
  const game = queue()?.game;
  if (!game) throw new Error('No duel is on');
  const view = t.services.sessions.view(game.sessionId, null);
  return {
    id: game.sessionId,
    white: view.seats.find((s) => s.id === 'white')?.user?.name,
    black: view.seats.find((s) => s.id === 'black')?.user?.name,
  };
}

const send = (p: Player, id: string, command: Parameters<Player['api']['sessions']['command']>[0]['command']) =>
  p.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command });

describe('winner stays', () => {
  it('keeps the winner, sends the loser to the back, sends both back after a draw, and restarts the countdown for leavers', async () => {
    const [alice, bob, carol] = await players('alice', 'bob', 'carol');
    await alice.api.chaos.join({ room: ROOM, setup: SETUP });
    expect(queue()).toMatchObject({ setup: SETUP, game: null, next: null });
    // A later setup doesn't overwrite the first one's.
    await bob.api.chaos.join({ room: ROOM, setup: { ...SETUP, mutators: 'roll' } });
    await carol.api.chaos.join({ room: ROOM });
    expect(queue()?.setup).toEqual(SETUP);
    expect(names(queue()?.line)).toEqual(['alice', 'bob', 'carol']);
    expect(queue()?.next).toMatchObject({ startsAt: t.time.now() + CHAOS_QUEUE_COUNTDOWN_MS });
    expect(names(queue()?.next?.players)).toEqual(['alice', 'bob']);

    t.time.advance(CHAOS_QUEUE_COUNTDOWN_MS);
    const first = duel();
    expect([first.white, first.black].sort()).toEqual(['alice', 'bob']);
    expect(queue()?.next).toBeNull();
    expect(t.services.sessions.view(first.id, null).config).toMatchObject({
      mutators: SETUP.mutators,
      timeControl: null,
      winnerStays: true,
    });

    await send(bob, first.id, { type: 'resign' });
    // The line decides who plays next, so there's no rematch.
    await expect(bob.api.sessions.rematch({ id: first.id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(names(queue()?.line)).toEqual(['alice', 'carol', 'bob']);
    expect(queue()?.streak).toMatchObject({ user: { name: 'alice' }, wins: 1 });
    expect(names(queue()?.next?.players)).toEqual(['alice', 'carol']);

    t.time.advance(CHAOS_QUEUE_COUNTDOWN_MS);
    const second = duel();
    expect([second.white, second.black].sort()).toEqual(['alice', 'carol']);
    // Both moved, then they agree to a draw: both go to the back, in playing order.
    const byName = { alice, carol } as Record<string, Player>;
    const white = byName[second.white!]!;
    const black = byName[second.black!]!;
    await send(white, second.id, { type: 'move', id: 'e2e4', ply: 0 });
    await send(black, second.id, { type: 'move', id: 'e7e5', ply: 1 });
    await send(white, second.id, { type: 'draw', action: 'offer' });
    const offer = t.services.sessions.view(second.id, null);
    await send(black, second.id, { type: 'draw', action: 'accept', offerId: offer.mode === 'chaos' ? offer.game!.drawOfferId! : 0 });
    expect(names(queue()?.line)).toEqual(['bob', 'alice', 'carol']);
    expect(queue()?.streak).toBeNull();
    expect(names(queue()?.next?.players)).toEqual(['bob', 'alice']);

    // Alice leaves during the countdown: it starts over for the next two.
    t.time.advance(4_000);
    await alice.api.chaos.leave({ room: ROOM });
    expect(names(queue()?.next?.players)).toEqual(['bob', 'carol']);
    expect(queue()?.next?.startsAt).toBe(t.time.now() + CHAOS_QUEUE_COUNTDOWN_MS);
    t.time.advance(CHAOS_QUEUE_COUNTDOWN_MS);
    expect([duel().white, duel().black].sort()).toEqual(['bob', 'carol']);
  });

  it('drops a player who leaves the line mid-duel or leaves the room, and closes when nobody is left', async () => {
    const [alice, bob, carol, dave] = await players('alice', 'bob', 'carol', 'dave');
    for (const p of [alice, bob, carol, dave]) await p.api.chaos.join({ room: ROOM, setup: SETUP });
    t.time.advance(CHAOS_QUEUE_COUNTDOWN_MS);
    const { id } = duel();

    // Bob steps out of line but finishes his duel, and wins it; he doesn't come back.
    await bob.api.chaos.leave({ room: ROOM });
    expect(names(queue()?.line)).toEqual(['alice', 'carol', 'dave']);
    await send(alice, id, { type: 'resign' });
    expect(names(queue()?.line)).toEqual(['carol', 'dave', 'alice']);
    expect(queue()?.streak).toBeNull();

    // Dave goes offline: out of line, and the countdown moves on to the next pair.
    await dave.leaveRoom();
    await tick();
    expect(names(queue()?.line)).toEqual(['carol', 'alice']);
    expect(names(queue()?.next?.players)).toEqual(['carol', 'alice']);

    await carol.api.chaos.leave({ room: ROOM });
    expect(queue()?.next).toBeNull();
    await alice.api.chaos.leave({ room: ROOM });
    expect(queue()).toBeNull();
  });

  it('only lets people in line change the settings', async () => {
    const [alice, bob] = await players('alice', 'bob');
    await alice.api.chaos.join({ room: ROOM });
    expect(queue()?.setup.mutators).toBe('roll');
    await expect(bob.api.chaos.setup({ room: ROOM, setup: SETUP })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await alice.api.chaos.setup({ room: ROOM, setup: SETUP });
    expect(queue()?.setup).toEqual(SETUP);
  });
});
