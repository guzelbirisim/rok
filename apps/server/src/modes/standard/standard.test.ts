import type { SessionView, StandardConfig, StandardView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SessionFinishedEvent } from '../../sessions/service';
import { ABANDON_MS, FLAG_DECIDE_MS } from '../../sessions/service';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from '../../sessions/testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

function board(view: SessionView): StandardView {
  if (view.mode !== 'standard' || !view.game) throw new Error('No standard game in this view');
  return view.game;
}

const untimed: StandardConfig = { timeControl: null, color: 'white' };
const timed = (initialMs: number, incrementMs = 0): StandardConfig => ({ timeControl: { initialMs, incrementMs }, color: 'white' });

/** Alice (white) and Bob (black) in the room, playing an accepted challenge, both watching. */
async function startGame(config: StandardConfig = untimed) {
  const alice = t.signIn('1', 'alice');
  const bob = t.signIn('2', 'bob');
  await alice.join();
  await bob.join();
  const challenge = await alice.api.lobby.challenge({ room: ROOM, to: bob.id, setup: { mode: 'standard', config } });
  const { sessionId: id } = await bob.api.lobby.accept({ id: challenge.id });
  const aliceWatch = await alice.watch(id);
  const bobWatch = await bob.watch(id);
  return { alice, bob, id, aliceWatch, bobWatch };
}

const current = (id: string) => t.services.sessions.view(id, null);

/** Plays UCI moves alternately, white first, from the current position. */
async function play(white: Player, black: Player, id: string, ucis: string[]) {
  for (const uci of ucis) {
    const view = current(id);
    const ply = board(view).moves.length;
    const mover = board(view).turn === 'white' ? white : black;
    await mover.api.sessions.command({ id, rev: view.rev, command: { type: 'move', uci, ply } });
  }
}

function finishedEvents(): SessionFinishedEvent[] {
  const seen: SessionFinishedEvent[] = [];
  t.services.events.on('session.finished', (e) => seen.push(e));
  return seen;
}

describe('standard 1v1', () => {
  it('plays to checkmate, shows legal moves only to the side to move, and records the game', async () => {
    const finished = finishedEvents();
    const { alice, bob, id, aliceWatch } = await startGame();
    const carol = t.signIn('3', 'carol');
    const spectator = await carol.watch(id);

    expect(spectator.first).toMatchObject({ mode: 'standard', status: 'active', yourSeats: [] });
    expect(board(spectator.first)).toMatchObject({ you: null, legalMoves: [], turn: 'white' });
    expect(board(aliceWatch.first).legalMoves).toHaveLength(20);
    expect(board(t.services.sessions.view(id, bob.user))).toMatchObject({ you: 'black', legalMoves: [] });

    await play(alice, bob, id, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const end = current(id);
    expect(end).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['black'], reason: 'checkmate' } });
    expect(board(end)).toMatchObject({ outcome: { result: '0-1', termination: 'checkmate' }, check: true, legalMoves: [] });
    expect(board(end).moves.map((m) => m.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);

    expect(end.gameIds).toHaveLength(1);
    const game = t.services.games.get(end.gameIds[0]!);
    expect(game).toMatchObject({
      mode: 'standard',
      origin: 'live',
      sessionId: id,
      result: '0-1',
      termination: 'checkmate',
      moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
      white: { kind: 'user', user: { id: '1' } },
      black: { kind: 'user', user: { id: '2' } },
    });
    expect(finished).toEqual([expect.objectContaining({ sessionId: id, mode: 'standard', gameIds: end.gameIds, roomId: 'w:room1' })]);

    // The spectator's feed catches up to the final position.
    let seen = await spectator.views.next();
    while (seen.status === 'active') seen = await spectator.views.next();
    expect(seen.result?.reason).toBe('checkmate');
  });

  it('rejects illegal moves, moves out of turn, stale plies and non-players without changing the game', async () => {
    const { alice, bob, id } = await startGame();
    const carol = t.signIn('3', 'carol');
    const move = (uci: string, ply: number) => ({ id, rev: current(id).rev, command: { type: 'move' as const, uci, ply } });

    await expect(alice.api.sessions.command(move('e2e5', 0))).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(bob.api.sessions.command(move('e7e5', 0))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(carol.api.sessions.command(move('e2e4', 0))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(alice.api.sessions.command({ id, rev: 0, command: { type: 'nope' } as never })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    const retry = move('e2e4', 0);
    await alice.api.sessions.command(retry);
    // The same request again (a client retry) is refused, never played twice.
    await expect(alice.api.sessions.command(retry)).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(board(current(id)).moves.map((m) => m.uci)).toEqual(['e2e4']);
  });

  it('ends on resignation', async () => {
    const { bob, id } = await startGame();
    await bob.api.sessions.command({ id, rev: current(id).rev, command: { type: 'resign' } });
    expect(current(id)).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['white'], reason: 'resign' } });
    await expect(bob.api.sessions.command({ id, rev: current(id).rev, command: { type: 'resign' } })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'This game is over',
    });
  });

  it('handles draw offers: answer without offer, decline, moving declines, and mutual offers agree', async () => {
    const { alice, bob, id } = await startGame();
    const draw = (p: Player, action: 'offer' | 'accept' | 'decline', offerId = board(current(id)).drawOfferId ?? undefined) =>
      p.api.sessions.command({ id, rev: current(id).rev, command: { type: 'draw', action, offerId } });

    await expect(draw(bob, 'accept')).rejects.toMatchObject({ code: 'CONFLICT' });
    await draw(alice, 'offer');
    expect(board(current(id)).drawOffer).toBe('white');
    await expect(draw(alice, 'offer')).rejects.toMatchObject({ code: 'CONFLICT' });
    await draw(bob, 'decline');
    expect(board(current(id)).drawOffer).toBeNull();

    await draw(bob, 'offer');
    await play(alice, bob, id, ['e2e4']);
    expect(board(current(id)).drawOffer).toBeNull();

    await draw(bob, 'offer');
    await draw(alice, 'offer');
    expect(current(id)).toMatchObject({ status: 'finished', result: { kind: 'draw', winners: [], reason: 'agreement' } });
  });

  it('refuses a late answer to a draw offer that was replaced', async () => {
    const { alice, bob, id } = await startGame();
    const command = (p: Player, action: 'offer' | 'accept' | 'decline', offerId?: number) =>
      p.api.sessions.command({ id, rev: current(id).rev, command: { type: 'draw', action, offerId } });
    await command(alice, 'offer');
    const first = board(current(id)).drawOfferId ?? undefined;
    await command(bob, 'decline', first);
    await command(alice, 'offer');
    // Bob's accept of the first offer arrives after Alice made a new one.
    await expect(command(bob, 'accept', first)).rejects.toMatchObject({ code: 'CONFLICT', message: 'That draw offer has changed' });
    expect(current(id).status).toBe('active');
    await command(bob, 'accept', board(current(id)).drawOfferId ?? undefined);
    expect(current(id)).toMatchObject({ result: { kind: 'draw', reason: 'agreement' } });
  });

  it('allows abort only until both sides have moved, and does not record aborted games', async () => {
    const first = await startGame();
    await play(first.alice, first.bob, first.id, ['e2e4', 'e7e5']);
    const late = { id: first.id, rev: current(first.id).rev, command: { type: 'abort' as const } };
    await expect(first.bob.api.sessions.command(late)).rejects.toMatchObject({ code: 'CONFLICT' });
    // A new challenge needs both players free.
    await first.bob.api.sessions.command({ id: first.id, rev: current(first.id).rev, command: { type: 'resign' } });

    const challenge = await first.alice.api.lobby.challenge({ room: ROOM, to: first.bob.id, setup: { mode: 'standard', config: untimed } });
    const { sessionId } = await first.bob.api.lobby.accept({ id: challenge.id });
    await play(first.alice, first.bob, sessionId, ['d2d4']);
    expect(board(current(sessionId)).canAbort).toBe(true);
    await first.bob.api.sessions.command({ id: sessionId, rev: current(sessionId).rev, command: { type: 'abort' } });
    expect(current(sessionId)).toMatchObject({ status: 'aborted', result: { kind: 'aborted', reason: 'aborted' }, gameIds: [] });
  });

  it('starts clocks after both first moves and adds the increment from then on', async () => {
    const { alice, bob, id } = await startGame(timed(60_000, 2_000));
    t.time.advance(30_000);
    await play(alice, bob, id, ['e2e4']);
    t.time.advance(20_000);
    await play(alice, bob, id, ['e7e5']);
    expect(current(id).clocks).toEqual({
      white: { remainingMs: 60_000, running: true },
      black: { remainingMs: 60_000, running: false },
    });
    t.time.advance(10_000);
    await play(alice, bob, id, ['g1f3']);
    t.time.advance(5_000);
    expect(current(id).clocks).toEqual({
      white: { remainingMs: 52_000, running: false },
      black: { remainingMs: 55_000, running: true },
    });
    const recorded = await bob.api.sessions.command({ id, rev: current(id).rev, command: { type: 'resign' } });
    expect(t.services.games.get(recorded.gameIds[0]!)?.moveTimes).toEqual([30_000, 20_000, 10_000]);
  });

  it('flags the side whose clock runs out, without anyone polling, and the winner takes it after the wait', async () => {
    const { alice, bob, id } = await startGame(timed(60_000));
    await play(alice, bob, id, ['e2e4', 'e7e5']);
    t.time.advance(59_000);
    await play(alice, bob, id, ['g1f3']);
    t.time.advance(59_999);
    expect(current(id).flagPending).toBeNull();
    t.time.advance(1);
    expect(current(id)).toMatchObject({
      status: 'active',
      flagPending: { flagged: 'black', decidedBy: ['white'] },
      clocks: { white: { remainingMs: 1_000, running: false }, black: { remainingMs: 0, running: false } },
    });
    t.time.advance(FLAG_DECIDE_MS);
    expect(current(id)).toMatchObject({
      status: 'finished',
      flagPending: null,
      result: { kind: 'win', winners: ['white'], reason: 'timeout' },
      clocks: { white: { remainingMs: 1_000, running: false }, black: { remainingMs: 0, running: false } },
    });
  });

  it('resumes after a restart without charging the downtime', async () => {
    const { alice, bob, id } = await startGame(timed(60_000));
    await play(alice, bob, id, ['e2e4', 'e7e5']);
    t.time.advance(10_000);
    await play(alice, bob, id, ['g1f3']);

    await t.restart(60 * 60_000);
    const resumed = current(id);
    expect(resumed).toMatchObject({
      status: 'active',
      // Frozen until both players are back.
      clocks: { white: { remainingMs: 50_000 }, black: { remainingMs: 60_000, running: false } },
    });

    await alice.join();
    await bob.join();
    await alice.watch(id);
    await bob.watch(id);
    t.time.advance(30_000);
    await play(alice, bob, id, ['b8c6']);
    expect(current(id).clocks?.black?.remainingMs).toBe(30_000);
    t.time.advance(50_000);
    expect(current(id).flagPending).toMatchObject({ flagged: 'white', decidedBy: ['black'] });
    t.time.advance(FLAG_DECIDE_MS);
    expect(current(id)).toMatchObject({ status: 'finished', result: { winners: ['black'], reason: 'timeout' } });
  });

  it('forfeits a player who stays away while the opponent waits', async () => {
    const { alice, bob, id, bobWatch } = await startGame();
    await play(alice, bob, id, ['e2e4', 'e7e5']);
    await bobWatch.close();
    expect(current(id).seats.find((s) => s.id === 'black')?.connected).toBe(false);
    t.time.advance(ABANDON_MS - 1);
    expect(current(id).status).toBe('active');
    t.time.advance(1);
    expect(current(id)).toMatchObject({ status: 'finished', result: { winners: ['white'], reason: 'abandoned' } });
  });

  it('aborts instead when the game barely started, and waits while both players are away', async () => {
    const { id, aliceWatch, bobWatch, alice } = await startGame();
    await aliceWatch.close();
    await bobWatch.close();
    t.time.advance(2 * ABANDON_MS);
    expect(current(id).status).toBe('active');
    // Alice coming back makes Bob's long absence count right away.
    await alice.watch(id);
    expect(current(id)).toMatchObject({ status: 'aborted', result: { kind: 'aborted' } });
  });

  it('treats leaving a running game as forfeiting it', async () => {
    const { alice, bob, id } = await startGame();
    await play(alice, bob, id, ['e2e4', 'e7e5']);
    await alice.api.sessions.leave({ id });
    expect(current(id)).toMatchObject({ status: 'finished', result: { winners: ['black'], reason: 'abandoned' } });
  });

  it('starts a rematch with colors swapped once both players ask', async () => {
    const { alice, bob, id, bobWatch } = await startGame(timed(180_000, 2_000));
    await bob.api.sessions.command({ id, rev: current(id).rev, command: { type: 'resign' } });
    await expect(t.signIn('3').api.sessions.rematch({ id })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect(await alice.api.sessions.rematch({ id })).toEqual({ nextSessionId: null });
    expect(current(id).rematch).toEqual({ requestedBy: ['1'], left: [], nextSessionId: null });
    const { nextSessionId } = await bob.api.sessions.rematch({ id });
    expect(nextSessionId).toBeTruthy();

    let seen = await bobWatch.views.next();
    while (!seen.rematch.nextSessionId) seen = await bobWatch.views.next();
    expect(seen.rematch.nextSessionId).toBe(nextSessionId);

    const next = current(nextSessionId!);
    expect(next).toMatchObject({
      status: 'active',
      previousSessionId: id,
      config: { timeControl: { initialMs: 180_000, incrementMs: 2_000 } },
    });
    expect(next.seats.map((s) => [s.id, s.user?.id])).toEqual([
      ['white', '2'],
      ['black', '1'],
    ]);
  });

  it('refuses a rematch once a player left', async () => {
    const { alice, bob, id } = await startGame();
    await bob.api.sessions.command({ id, rev: current(id).rev, command: { type: 'resign' } });
    await alice.api.sessions.rematch({ id });
    await bob.api.sessions.leave({ id });
    expect(current(id).rematch).toEqual({ requestedBy: ['1'], left: ['2'], nextSessionId: null });
    await expect(alice.api.sessions.rematch({ id })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('serves finished games to late watchers and 404s unknown ones', async () => {
    const { bob, id } = await startGame();
    await bob.api.sessions.command({ id, rev: current(id).rev, command: { type: 'resign' } });
    const late = await t.signIn('3').watch(id);
    expect(late.first).toMatchObject({ id, status: 'finished' });
    await expect(t.signIn('4').api.sessions.get({ id: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
