import type { SessionView, StandardConfig, StandardView } from '@rok/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { modes } from '../modes';
import { standardMode } from '../modes/standard/mode';
import { FLAG_DECIDE_MS, GIFT_COOLDOWN_MS, GIFT_MS, KEEP_PLAYING_MS } from './service';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from './testing';

let t: LiveTestContext;

afterEach(() => t.close());

const ONE_MINUTE: StandardConfig = { timeControl: { initialMs: 60_000, incrementMs: 0 }, color: 'white' };

/** White king and queen against a bare black king: Black can't mate, White can. */
const QUEEN_VS_KING = 'k7/8/8/8/8/8/7Q/K7 w - - 0 1';

/** Classic that starts from `fen`, to reach endings without playing a whole game. */
function standardFrom(fen: string): typeof standardMode {
  return { ...standardMode, init: (config, occupied, ctx) => ({ ...standardMode.init(config, occupied, ctx), initialFen: fen }) };
}

const current = (id: string, p?: Player): SessionView => t.services.sessions.view(id, p?.user ?? null);

const board = (view: SessionView): StandardView => {
  if (view.mode !== 'standard' || !view.game) throw new Error('No standard game in this view');
  return view.game;
};

/** Alice (white) and Bob (black) in the room, playing an accepted 1+0 challenge, both watching. */
async function startGame(fen?: string) {
  t = await createLiveTestContext(fen ? { modes: { ...modes, standard: standardFrom(fen) } } : {});
  const alice = t.signIn('1', 'alice');
  const bob = t.signIn('2', 'bob');
  await alice.join();
  await bob.join();
  const challenge = await alice.api.lobby.challenge({ room: ROOM, to: bob.id, setup: { mode: 'standard', config: ONE_MINUTE } });
  const { sessionId: id } = await bob.api.lobby.accept({ id: challenge.id });
  await alice.watch(id);
  await bob.watch(id);
  return { alice, bob, id };
}

async function play(white: Player, black: Player, id: string, ucis: string[]) {
  for (const uci of ucis) {
    const view = current(id);
    const mover = board(view).turn === 'white' ? white : black;
    await mover.api.sessions.command({ id, rev: view.rev, command: { type: 'move', uci, ply: board(view).moves.length } });
  }
}

/** Both sides moved once; then Black thinks until their minute is up and the game pauses. */
async function flagBlack() {
  const game = await startGame();
  await play(game.alice, game.bob, game.id, ['e2e4', 'e7e5', 'g1f3']);
  t.time.advance(60_000);
  return game;
}

describe('keep playing after a flag', () => {
  it('pauses on a flag, refuses moves, and Keep playing gives the flagged side 2:00 with their clock running again', async () => {
    const { alice, bob, id } = await flagBlack();
    expect(current(id)).toMatchObject({
      status: 'active',
      result: null,
      flagPending: { flagged: 'black', decidedBy: ['white'], deadlineAt: t.time.now() + FLAG_DECIDE_MS },
      clocks: { white: { remainingMs: 60_000, running: false }, black: { remainingMs: 0, running: false } },
    });
    await expect(play(alice, bob, id, ['b8c6'])).rejects.toMatchObject({ code: 'CONFLICT' });
    // Only the winning side decides.
    await expect(bob.api.sessions.decideFlag({ id, keep: true })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(t.signIn('3').api.sessions.decideFlag({ id, keep: false })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    t.time.advance(10_000);
    await alice.api.sessions.decideFlag({ id, keep: true });
    expect(current(id)).toMatchObject({
      status: 'active',
      flagPending: null,
      clocks: { white: { remainingMs: 60_000, running: false }, black: { remainingMs: KEEP_PLAYING_MS, running: true } },
    });
    // The first answer counted.
    await expect(alice.api.sessions.decideFlag({ id, keep: false })).rejects.toMatchObject({ code: 'CONFLICT' });

    t.time.advance(5_000);
    await play(alice, bob, id, ['b8c6']);
    expect(current(id).clocks).toEqual({
      white: { remainingMs: 60_000, running: true },
      black: { remainingMs: KEEP_PLAYING_MS - 5_000, running: false },
    });
  });

  it('can happen again after Keep playing', async () => {
    const { alice, id } = await flagBlack();
    await alice.api.sessions.decideFlag({ id, keep: true });
    t.time.advance(KEEP_PLAYING_MS);
    expect(current(id).flagPending).toMatchObject({ flagged: 'black' });
    await alice.api.sessions.decideFlag({ id, keep: false });
    expect(current(id)).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['white'], reason: 'timeout' } });
  });

  it('ends with the usual timeout result when the winner takes the win', async () => {
    const { alice, id } = await flagBlack();
    await alice.api.sessions.decideFlag({ id, keep: false });
    const end = current(id);
    expect(end).toMatchObject({ status: 'finished', flagPending: null, result: { kind: 'win', winners: ['white'], reason: 'timeout' } });
    expect(t.services.games.get(end.gameIds[0]!)).toMatchObject({ result: '1-0', termination: 'timeout' });
  });

  it('gives the win once nobody answered within the time to decide', async () => {
    const { alice, id } = await flagBlack();
    t.time.advance(FLAG_DECIDE_MS - 1);
    expect(current(id)).toMatchObject({ status: 'active', flagPending: { flagged: 'black' } });
    t.time.advance(1);
    expect(current(id)).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['white'], reason: 'timeout' } });
    await expect(alice.api.sessions.decideFlag({ id, keep: true })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('ends at once as a draw when the other side has nothing to mate with', async () => {
    const { alice, bob, id } = await startGame(QUEEN_VS_KING);
    await play(alice, bob, id, ['h2h3', 'a8a7']);
    t.time.advance(60_000);
    expect(current(id)).toMatchObject({
      status: 'finished',
      flagPending: null,
      result: { kind: 'draw', winners: [], reason: 'timeout' },
    });
  });

  it('never pauses tournament games', async () => {
    t = await createLiveTestContext();
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const id = t.services.sessions.startMatch({
      mode: 'standard',
      config: ONE_MINUTE,
      players: [alice.user, bob.user],
      roomId: null,
      guildId: null,
      origin: { kind: 'tournament', tournamentId: 'cup' },
    });
    await alice.watch(id);
    await bob.watch(id);
    expect(current(id, alice).giveTimeTo).toBeNull();
    await expect(alice.api.sessions.giveTime({ id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await play(alice, bob, id, ['e2e4', 'e7e5']);
    t.time.advance(60_000);
    expect(current(id)).toMatchObject({ status: 'finished', flagPending: null, result: { winners: ['black'], reason: 'timeout' } });
  });

  it('keeps a pending flag through a restart, with the downtime not counted', async () => {
    const { alice, bob, id } = await flagBlack();
    t.time.advance(10_000);
    await t.restart(60 * 60_000);
    const resumed = current(id);
    expect(resumed).toMatchObject({ status: 'active', flagPending: { flagged: 'black', deadlineAt: t.time.now() + 20_000 } });
    expect(Object.values(resumed.clocks ?? {}).some((c) => c.running)).toBe(false);

    await alice.join();
    await bob.join();
    await alice.watch(id);
    await bob.watch(id);
    t.time.advance(19_999);
    expect(current(id).status).toBe('active');
    await alice.api.sessions.decideFlag({ id, keep: true });
    expect(current(id).clocks?.black).toEqual({ remainingMs: KEEP_PLAYING_MS, running: true });
  });
});

describe('give time', () => {
  it("adds 30 s to the opponent's clock, tells everyone who gave it, and allows one gift every 3 s", async () => {
    const { alice, bob, id } = await startGame();
    expect(current(id, alice).giveTimeTo).toBe('black');
    expect(current(id, bob).giveTimeTo).toBe('white');
    expect(current(id).giveTimeTo).toBeNull();

    await alice.api.sessions.giveTime({ id });
    expect(current(id)).toMatchObject({
      clocks: { black: { remainingMs: 60_000 + GIFT_MS } },
      timeGift: { id: 1, from: { id: alice.id, name: 'alice' }, clock: 'black' },
    });
    await expect(alice.api.sessions.giveTime({ id })).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    // The limit is per player.
    await bob.api.sessions.giveTime({ id });
    t.time.advance(GIFT_COOLDOWN_MS - 1);
    await expect(alice.api.sessions.giveTime({ id })).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    t.time.advance(1);
    await alice.api.sessions.giveTime({ id });
    expect(current(id)).toMatchObject({
      clocks: { white: { remainingMs: 60_000 + GIFT_MS }, black: { remainingMs: 60_000 + 2 * GIFT_MS } },
      timeGift: { id: 3, clock: 'black' },
    });
    await expect(t.signIn('3').api.sessions.giveTime({ id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('moves a running clock flag back', async () => {
    const { alice, bob, id } = await startGame();
    await play(alice, bob, id, ['e2e4', 'e7e5', 'g1f3']);
    t.time.advance(50_000);
    await alice.api.sessions.giveTime({ id });
    t.time.advance(39_999);
    expect(current(id)).toMatchObject({ flagPending: null, clocks: { black: { remainingMs: 1, running: true } } });
    t.time.advance(1);
    expect(current(id).flagPending).toMatchObject({ flagged: 'black' });
    // Nobody gives time while the game is paused.
    expect(current(id, alice).giveTimeTo).toBeNull();
    await expect(alice.api.sessions.giveTime({ id })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('is not offered in untimed games', async () => {
    t = await createLiveTestContext();
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    await alice.join();
    await bob.join();
    const challenge = await alice.api.lobby.challenge({
      room: ROOM,
      to: bob.id,
      setup: { mode: 'standard', config: { timeControl: null, color: 'white' } },
    });
    const { sessionId: id } = await bob.api.lobby.accept({ id: challenge.id });
    expect(current(id, alice).giveTimeTo).toBeNull();
    await expect(alice.api.sessions.giveTime({ id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
