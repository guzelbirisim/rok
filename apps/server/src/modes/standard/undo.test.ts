import type { SessionView, StandardCommand, StandardConfig, StandardView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
const current = (id: string) => t.services.sessions.view(id, null);

/** Alice (white) and Bob (black) playing an accepted challenge, both watching. */
async function startGame(config: StandardConfig = untimed) {
  const alice = t.signIn('1', 'alice');
  const bob = t.signIn('2', 'bob');
  await alice.join();
  await bob.join();
  const challenge = await alice.api.lobby.challenge({ room: ROOM, to: bob.id, setup: { mode: 'standard', config } });
  const { sessionId: id } = await bob.api.lobby.accept({ id: challenge.id });
  await alice.watch(id);
  await bob.watch(id);
  return { alice, bob, id };
}

const send = (p: Player, id: string, command: StandardCommand) => p.api.sessions.command({ id, rev: current(id).rev, command });
const undo = (
  p: Player,
  id: string,
  action: 'offer' | 'accept' | 'decline' | 'cancel',
  offerId = board(current(id)).undoOfferId ?? undefined,
) => send(p, id, { type: 'undo', action, offerId });

async function play(white: Player, black: Player, id: string, ucis: string[]) {
  for (const uci of ucis) {
    const game = board(current(id));
    await send(game.turn === 'white' ? white : black, id, { type: 'move', uci, ply: game.moves.length });
  }
}

const sans = (id: string) => board(current(id)).moves.map((m) => m.san);

describe('takebacks', () => {
  it("takes back one move when the opponent hasn't replied yet", async () => {
    const { alice, bob, id } = await startGame();
    await play(alice, bob, id, ['e2e4', 'e7e5', 'g1f3']);
    await undo(alice, id, 'offer');
    expect(board(t.services.sessions.view(id, alice.user))).toMatchObject({ undoOffer: 'white', undoOfferId: 1, canUndo: false });
    await undo(bob, id, 'accept');
    expect(sans(id)).toEqual(['e4', 'e5']);
    expect(board(current(id))).toMatchObject({ turn: 'white', undoOffer: null });
  });

  it('takes back two moves when the opponent already replied, so it is the asker’s move again', async () => {
    const { alice, bob, id } = await startGame();
    await play(alice, bob, id, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    await undo(alice, id, 'offer');
    await undo(bob, id, 'accept');
    expect(sans(id)).toEqual(['e4', 'e5']);
    expect(board(current(id)).turn).toBe('white');
  });

  it('keeps clock times and runs the new side to move', async () => {
    const { alice, bob, id } = await startGame({ timeControl: { initialMs: 60_000, incrementMs: 0 }, color: 'white' });
    await play(alice, bob, id, ['e2e4', 'e7e5']);
    t.time.advance(5_000);
    await play(alice, bob, id, ['g1f3']);
    t.time.advance(3_000);
    await undo(alice, id, 'offer');
    t.time.advance(2_000);
    await undo(bob, id, 'accept');
    expect(current(id).clocks).toEqual({ white: { remainingMs: 55_000, running: true }, black: { remainingMs: 55_000, running: false } });
  });

  it('stops a player who was turned down from asking again until someone moves', async () => {
    const { alice, bob, id } = await startGame();
    await play(alice, bob, id, ['e2e4']);
    await undo(alice, id, 'offer');
    await undo(bob, id, 'decline');
    expect(board(t.services.sessions.view(id, alice.user)).canUndo).toBe(false);
    await expect(undo(alice, id, 'offer')).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'They said no. You can ask again after the next move.',
    });
    await play(alice, bob, id, ['e7e5']);
    await undo(alice, id, 'offer');
    expect(board(current(id)).undoOffer).toBe('white');
  });

  it('is withdrawn by a move or by the asker, and needs a move of your own first', async () => {
    const { alice, bob, id } = await startGame();
    await expect(undo(alice, id, 'offer')).rejects.toMatchObject({ message: 'Make a move first' });
    await play(alice, bob, id, ['e2e4']);
    await expect(undo(bob, id, 'offer')).rejects.toMatchObject({ message: 'Make a move first' });
    await undo(alice, id, 'offer');
    await play(alice, bob, id, ['e7e5']);
    expect(board(current(id)).undoOffer).toBeNull();
    await undo(alice, id, 'offer');
    await undo(alice, id, 'cancel');
    expect(board(t.services.sessions.view(id, alice.user))).toMatchObject({ undoOffer: null, canUndo: true });
  });

  it('refuses an answer to a request that was replaced', async () => {
    const { alice, bob, id } = await startGame();
    await play(alice, bob, id, ['e2e4']);
    await undo(alice, id, 'offer');
    const first = board(current(id)).undoOfferId ?? undefined;
    await undo(alice, id, 'cancel');
    await undo(alice, id, 'offer');
    await expect(undo(bob, id, 'accept', first)).rejects.toMatchObject({ code: 'CONFLICT', message: 'That undo request has changed' });
    expect(sans(id)).toEqual(['e4']);
  });

  it('clears a draw offer and records only the moves that stayed', async () => {
    const { alice, bob, id } = await startGame();
    await play(alice, bob, id, ['f2f3', 'e7e5', 'g2g3']);
    await send(bob, id, { type: 'draw', action: 'offer' });
    await undo(alice, id, 'offer');
    await undo(bob, id, 'accept');
    expect(board(current(id)).drawOffer).toBeNull();
    await play(alice, bob, id, ['g2g4', 'd8h4']);
    const end = current(id);
    expect(end.result).toMatchObject({ kind: 'win', winners: ['black'], reason: 'checkmate' });
    const game = t.services.games.get(end.gameIds[0] ?? '');
    expect(game?.moves).toEqual(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    // The estimated rating skips games with takebacks, so the record says who took one.
    expect(game?.meta?.assists).toEqual({ white: { hints: 0, takebacks: 1 }, black: { hints: 0, takebacks: 0 } });
  });

  it('is off in tournament games', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const id = t.services.sessions.startMatch({
      mode: 'standard',
      config: untimed,
      players: [alice.user, bob.user],
      roomId: null,
      guildId: null,
      origin: { kind: 'tournament', tournamentId: 't1' },
    });
    await play(alice, bob, id, ['e2e4']);
    expect(board(t.services.sessions.view(id, alice.user)).canUndo).toBe(false);
    await expect(undo(alice, id, 'offer')).rejects.toMatchObject({ message: 'Takebacks are off in tournament games' });
  });
});
