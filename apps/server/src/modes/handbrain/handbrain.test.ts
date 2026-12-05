import type { HandBrainCommand, HandBrainConfig, HandBrainPiece, HandBrainView, SessionView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FLAG_DECIDE_MS } from '../../sessions/service';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from '../../sessions/testing';
import { type Actor, CommandRejected, type ModeContext } from '../../sessions/types';
import { type HandBrainState, handBrainMode as mode } from './mode';

const ctx: ModeContext = { now: 1_000, random: () => 0 };
const actors = {
  whiteBrain: { userId: 'wb', seatIds: ['white-brain'] },
  whiteHand: { userId: 'wh', seatIds: ['white-hand'] },
  blackBrain: { userId: 'bb', seatIds: ['black-brain'] },
  blackHand: { userId: 'bh', seatIds: ['black-hand'] },
} satisfies Record<string, Actor>;

const untimed: HandBrainConfig = { timeControl: null };

function fresh(initialFen?: string): HandBrainState {
  const state = mode.init(untimed, [], ctx);
  return initialFen ? { ...state, initialFen } : state;
}

function rejection(fn: () => unknown): { reason: string; message: string } {
  try {
    fn();
  } catch (err) {
    if (err instanceof CommandRejected) return { reason: err.reason, message: err.message };
    throw err;
  }
  throw new Error('Expected the command to be rejected');
}

/** Plays `[piece, uci]` turns: the side to move's brain picks, then its hand moves. */
function play(state: HandBrainState, turns: [HandBrainPiece, string][]): HandBrainState {
  let s = state;
  for (const [piece, uci] of turns) {
    const white = mode.view(s, null).turn === 'white';
    const ply = s.moves.length;
    s = mode.apply(s, white ? actors.whiteBrain : actors.blackBrain, { type: 'pick', piece, ply }, ctx).state;
    s = mode.apply(s, white ? actors.whiteHand : actors.blackHand, { type: 'move', uci, ply }, ctx).state;
  }
  return s;
}

const FOOLS_MATE: [HandBrainPiece, string][] = [
  ['p', 'f2f3'],
  ['p', 'e7e5'],
  ['p', 'g2g4'],
  ['q', 'd8h4'],
];

describe('hand and brain rules', () => {
  it('lets the brain pick only a piece type that can move, then shows the hand only those moves', () => {
    const start = fresh();
    expect(mode.view(start, actors.whiteBrain)).toMatchObject({ phase: 'pick', pick: null, pickable: ['p', 'n'], legalMoves: [] });
    expect(mode.view(start, actors.whiteHand)).toMatchObject({ pickable: [], legalMoves: [] });
    expect(rejection(() => mode.apply(start, actors.whiteBrain, { type: 'pick', piece: 'b', ply: 0 }, ctx))).toEqual({
      reason: 'illegal',
      message: 'No bishop can move right now',
    });

    const picked = mode.apply(start, actors.whiteBrain, { type: 'pick', piece: 'n', ply: 0 }, ctx).state;
    expect(mode.view(picked, actors.whiteHand)).toMatchObject({ phase: 'move', pick: 'n', legalMoves: ['b1a3', 'b1c3', 'g1f3', 'g1h3'] });
    expect(mode.view(picked, actors.blackHand)).toMatchObject({ pick: 'n', legalMoves: [] });
    expect(mode.view(picked, actors.whiteBrain).pickable).toEqual([]);
  });

  it('refuses the wrong role, the other team, a second pick, stale plies and the wrong piece type', () => {
    const start = fresh();
    expect(rejection(() => mode.apply(start, actors.whiteHand, { type: 'pick', piece: 'p', ply: 0 }, ctx))).toEqual({
      reason: 'not_your_turn',
      message: 'Only your brain picks the piece',
    });
    expect(rejection(() => mode.apply(start, actors.whiteHand, { type: 'move', uci: 'e2e4', ply: 0 }, ctx))).toEqual({
      reason: 'not_your_turn',
      message: 'Wait for your brain to pick a piece',
    });
    expect(rejection(() => mode.apply(start, actors.blackBrain, { type: 'pick', piece: 'p', ply: 0 }, ctx)).reason).toBe('not_your_turn');

    const picked = mode.apply(start, actors.whiteBrain, { type: 'pick', piece: 'n', ply: 0 }, ctx).state;
    expect(rejection(() => mode.apply(picked, actors.whiteBrain, { type: 'pick', piece: 'p', ply: 0 }, ctx))).toEqual({
      reason: 'conflict',
      message: 'You already picked the knight',
    });
    expect(rejection(() => mode.apply(picked, actors.whiteBrain, { type: 'move', uci: 'g1f3', ply: 0 }, ctx))).toEqual({
      reason: 'not_your_turn',
      message: 'Only your hand moves the pieces',
    });
    expect(rejection(() => mode.apply(picked, actors.whiteHand, { type: 'move', uci: 'e2e4', ply: 0 }, ctx))).toEqual({
      reason: 'illegal',
      message: 'Your brain said knight. Move a knight.',
    });
    expect(rejection(() => mode.apply(picked, actors.whiteHand, { type: 'move', uci: 'g1f3', ply: 1 }, ctx)).reason).toBe('stale');
    expect(rejection(() => mode.apply(picked, actors.whiteHand, { type: 'move', uci: 'g1e2', ply: 0 }, ctx)).reason).toBe('illegal');
    expect(rejection(() => mode.apply(picked, { userId: 'x', seatIds: [] }, { type: 'resign' }, ctx)).reason).toBe('not_your_turn');
  });

  it('ends in checkmate and keeps the called piece of every move', () => {
    const end = play(fresh(), FOOLS_MATE);
    expect(mode.result(end)).toEqual({ kind: 'win', winners: ['black'], reason: 'checkmate' });
    expect(mode.view(end, null).moves.map((m) => m.piece)).toEqual(['p', 'p', 'p', 'q']);
    expect(mode.runningClocks(end)).toEqual([]);
  });

  it('lets either team member resign or handle draw offers for the team', () => {
    const start = fresh();
    expect(mode.result(mode.apply(start, actors.blackHand, { type: 'resign' }, ctx).state)).toEqual({
      kind: 'win',
      winners: ['white'],
      reason: 'resign',
    });
    const offered = mode.apply(start, actors.whiteHand, { type: 'draw', action: 'offer' }, ctx).state;
    expect(rejection(() => mode.apply(offered, actors.whiteBrain, { type: 'draw', action: 'offer' }, ctx)).message).toBe(
      'Your team already offered a draw',
    );
    expect(mode.result(mode.apply(offered, actors.blackBrain, { type: 'draw', action: 'accept', offerId: 1 }, ctx).state)).toMatchObject({
      kind: 'draw',
      reason: 'agreement',
    });
    // White's pick doesn't answer Black's offer; White's move declines it.
    const blackOffer = mode.apply(start, actors.blackHand, { type: 'draw', action: 'offer' }, ctx).state;
    const whitePicked = mode.apply(blackOffer, actors.whiteBrain, { type: 'pick', piece: 'p', ply: 0 }, ctx).state;
    expect(whitePicked.drawOffer).toEqual({ by: 'black', id: 1 });
    expect(mode.apply(whitePicked, actors.whiteHand, { type: 'move', uci: 'e2e4', ply: 0 }, ctx).state.drawOffer).toBeNull();
  });

  it('flags like standard chess: a loss unless the other team cannot mate', () => {
    const state = fresh('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    expect(mode.result(mode.onFlag(state, 'white', ctx).state)).toEqual({ kind: 'draw', winners: [], reason: 'timeout' });
    expect(mode.result(mode.onFlag(state, 'black', ctx).state)).toEqual({ kind: 'win', winners: ['white'], reason: 'timeout' });
  });

  it('keeps working on a state loaded back from JSON, mid-turn', () => {
    const picked = mode.apply(play(fresh(), [['p', 'e2e4']]), actors.blackBrain, { type: 'pick', piece: 'n', ply: 1 }, ctx).state;
    const stored: HandBrainState = JSON.parse(JSON.stringify(picked));
    expect(mode.view(stored, actors.blackHand).legalMoves.toSorted()).toEqual(['b8a6', 'b8c6', 'g8f6', 'g8h6']);
  });

  it('swaps roles and colors on a rematch', () => {
    expect(mode.rematchSeats?.(untimed, ['a', 'b', 'c', 'd'])).toEqual(['d', 'c', 'b', 'a']);
  });
});

describe('hand and brain premoves', () => {
  it("lets the waiting team's brain call a piece ahead that becomes the pick once the other team moves", () => {
    let s = play(fresh(), [['p', 'e2e4']]);
    // Black to move: White's brain calls ahead; only White sees it.
    expect(rejection(() => mode.apply(s, actors.whiteHand, { type: 'prepick', piece: 'n', ply: 1 }, ctx)).message).toBe(
      'Only your brain picks the piece',
    );
    expect(rejection(() => mode.apply(s, actors.blackBrain, { type: 'prepick', piece: 'n', ply: 1 }, ctx)).reason).toBe('not_your_turn');
    expect(rejection(() => mode.apply(s, actors.whiteBrain, { type: 'prepick', piece: 'n', ply: 0 }, ctx)).reason).toBe('stale');
    s = mode.apply(s, actors.whiteBrain, { type: 'prepick', piece: 'n', ply: 1 }, ctx).state;
    expect(mode.view(s, actors.whiteHand).prePick).toBe('n');
    expect(mode.view(s, actors.blackBrain).prePick).toBeNull();
    expect(mode.view(s, null).prePick).toBeNull();

    s = play(s, [['p', 'e7e5']]);
    // White's turn opens with the knight already called: the hand moves at once.
    expect(mode.view(s, actors.whiteHand)).toMatchObject({
      phase: 'move',
      pick: 'n',
      prePick: null,
      legalMoves: ['b1a3', 'b1c3', 'g1e2', 'g1f3', 'g1h3'],
    });
    s = mode.apply(s, actors.whiteHand, { type: 'move', uci: 'g1f3', ply: 2 }, ctx).state;
    expect(s.pieces).toEqual(['p', 'p', 'n']);
  });

  it('drops a call ahead that cannot move when the turn comes, and takes one back on request', () => {
    // White's queen can't move yet, so a queen called ahead is dropped and the brain picks as usual.
    let s = play(fresh(), [['p', 'g2g3']]);
    s = mode.apply(s, actors.whiteBrain, { type: 'prepick', piece: 'q', ply: 1 }, ctx).state;
    s = play(s, [['p', 'a7a6']]);
    expect(mode.view(s, actors.whiteBrain)).toMatchObject({ phase: 'pick', pick: null, prePick: null, pickable: ['p', 'n', 'b'] });

    // While White thinks, Black's brain calls a rook ahead and takes it back.
    s = mode.apply(s, actors.blackBrain, { type: 'prepick', piece: 'r', ply: 2 }, ctx).state;
    expect(mode.view(s, actors.blackHand).prePick).toBe('r');
    s = mode.apply(s, actors.blackBrain, { type: 'prepick', piece: null, ply: 2 }, ctx).state;
    expect(mode.view(s, actors.blackHand).prePick).toBeNull();
    s = play(s, [['p', 'a2a3']]);
    expect(mode.view(s, actors.blackHand)).toMatchObject({ phase: 'pick', pick: null });
  });
});

describe('hand and brain 2v1', () => {
  const soloWhite: Actor = { userId: 'wb', seatIds: ['white-brain', 'white-hand'] };

  it('gives the player alone on a team both seats, and they move without a pick', () => {
    const user = (id: string) => ({ id, name: id, avatarUrl: '' });
    const seated = [
      { seatId: 'white-brain', user: null, ready: false },
      { seatId: 'white-hand', user: user('wh'), ready: true },
      { seatId: 'black-brain', user: user('bb'), ready: true },
      { seatId: 'black-hand', user: user('bh'), ready: true },
    ];
    expect(mode.minOccupied(untimed)).toBe(3);
    expect(mode.fillSeats?.(untimed, seated).map((s) => s.user?.id ?? null)).toEqual(['wh', 'wh', 'bb', 'bh']);

    let s = fresh();
    expect(mode.view(s, soloWhite)).toMatchObject({ you: { color: 'white', solo: true }, pickable: [], phase: 'pick' });
    expect(mode.view(s, soloWhite).legalMoves).toHaveLength(20);
    s = mode.apply(s, soloWhite, { type: 'move', uci: 'g1f3', ply: 0 }, ctx).state;
    expect(s.pieces).toEqual(['n']);
    // The pair still plays hand and brain.
    expect(rejection(() => mode.apply(s, actors.blackHand, { type: 'move', uci: 'e7e5', ply: 1 }, ctx)).message).toBe(
      'Wait for your brain to pick a piece',
    );
    expect(mode.view(s, actors.blackHand).you).toEqual({ color: 'black', role: 'hand', solo: false });
  });
});

// ---------- live sessions ----------

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

function board(view: SessionView): HandBrainView {
  if (view.mode !== 'handbrain' || !view.game) throw new Error('No hand and brain game in this view');
  return view.game;
}

/** Four players at a hand and brain table in seat order (white brain, white hand, black brain, black hand), started and watching. */
async function startGame(config: HandBrainConfig = untimed) {
  const players = [t.signIn('1', 'ann'), t.signIn('2', 'ben'), t.signIn('3', 'cat'), t.signIn('4', 'dan')] as const;
  for (const p of players) await p.join();
  const [wb, wh, bb, bh] = players;
  const { id } = await wb.api.sessions.create({ room: ROOM, setup: { mode: 'handbrain', config } });
  await wh.api.sessions.sit({ id, seatId: 'white-hand' });
  await bb.api.sessions.sit({ id, seatId: 'black-brain' });
  await bh.api.sessions.sit({ id, seatId: 'black-hand' });
  for (const p of [wh, bb, bh]) await p.api.sessions.ready({ id, ready: true });
  await wb.api.sessions.start({ id });
  for (const p of players) await p.watch(id);
  return { wb, wh, bb, bh, id };
}

const current = (id: string) => t.services.sessions.view(id, null);

function send(player: Player, id: string, command: HandBrainCommand) {
  return player.api.sessions.command({ id, rev: current(id).rev, command });
}

describe('hand and brain sessions', () => {
  it('plays a full game between two teams of two and records it with both teams', async () => {
    const { wb, wh, bb, bh, id } = await startGame();
    const turns: [Player, Player][] = [
      [wb, wh],
      [bb, bh],
      [wb, wh],
      [bb, bh],
    ];
    for (const [i, [piece, uci]] of FOOLS_MATE.entries()) {
      const [brain, hand] = turns[i]!;
      const afterPick = await send(brain, id, { type: 'pick', piece, ply: i });
      expect(board(afterPick)).toMatchObject({ phase: 'move', pick: piece, you: { role: 'brain' } });
      await send(hand, id, { type: 'move', uci, ply: i });
    }

    const end = current(id);
    expect(end).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['black'], reason: 'checkmate' } });
    const game = t.services.games.get(end.gameIds[0]!);
    expect(game).toMatchObject({
      mode: 'handbrain',
      moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
      result: '0-1',
      termination: 'checkmate',
      white: { kind: 'team', name: 'ann & ben', members: [wb.user, wh.user] },
      black: { kind: 'team', name: 'cat & dan', members: [bb.user, bh.user] },
    });
  });

  it('runs one clock per team across the pick and the move, from the second move on', async () => {
    const { wb, wh, bb, bh, id } = await startGame({ timeControl: { initialMs: 60_000, incrementMs: 2_000 } });
    await send(wb, id, { type: 'pick', piece: 'p', ply: 0 });
    await send(wh, id, { type: 'move', uci: 'e2e4', ply: 0 });
    t.time.advance(5_000);
    await send(bb, id, { type: 'pick', piece: 'p', ply: 1 });
    await send(bh, id, { type: 'move', uci: 'e7e5', ply: 1 });
    expect(current(id).clocks).toEqual({ white: { remainingMs: 60_000, running: true }, black: { remainingMs: 60_000, running: false } });

    t.time.advance(3_000);
    await send(wb, id, { type: 'pick', piece: 'n', ply: 2 });
    expect(current(id).clocks?.white).toEqual({ remainingMs: 57_000, running: true });
    t.time.advance(4_000);
    await send(wh, id, { type: 'move', uci: 'g1f3', ply: 2 });
    expect(current(id).clocks).toEqual({ white: { remainingMs: 55_000, running: false }, black: { remainingMs: 60_000, running: true } });

    t.time.advance(60_000);
    expect(current(id)).toMatchObject({ status: 'active', flagPending: { flagged: 'black', decidedBy: ['white'] } });
    t.time.advance(FLAG_DECIDE_MS);
    expect(current(id)).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['white'], reason: 'timeout' } });
  });

  it('rejects commands from the wrong role over the API', async () => {
    const { wh, bb, id } = await startGame();
    await expect(send(wh, id, { type: 'pick', piece: 'p', ply: 0 })).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'Only your brain picks the piece',
    });
    await expect(send(bb, id, { type: 'pick', piece: 'p', ply: 0 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('starts a rematch with roles swapped once all four ask', async () => {
    const { wb, wh, bb, bh, id } = await startGame();
    await send(wh, id, { type: 'resign' });
    for (const p of [wb, wh, bb]) expect(await p.api.sessions.rematch({ id })).toEqual({ nextSessionId: null });
    const { nextSessionId } = await bh.api.sessions.rematch({ id });
    const next = current(nextSessionId!);
    expect(next.seats.map((s) => [s.id, s.user?.name])).toEqual([
      ['white-brain', 'dan'],
      ['white-hand', 'cat'],
      ['black-brain', 'ben'],
      ['black-hand', 'ann'],
    ]);
  });
});

describe('hand and brain 2v1 sessions', () => {
  it('starts with three, lets the solo player just move, and stores the picks in the replay', async () => {
    const players = [t.signIn('1', 'ann'), t.signIn('3', 'cat'), t.signIn('4', 'dan')] as const;
    for (const p of players) await p.join();
    const [solo, bb, bh] = players;
    const { id } = await solo.api.sessions.create({ room: ROOM, setup: { mode: 'handbrain', config: untimed } });
    await bb.api.sessions.sit({ id, seatId: 'black-brain' });
    await bb.api.sessions.ready({ id, ready: true });
    await expect(solo.api.sessions.start({ id })).rejects.toMatchObject({ message: 'Waiting for more players' });
    await bh.api.sessions.sit({ id, seatId: 'black-hand' });
    await bh.api.sessions.ready({ id, ready: true });
    await solo.api.sessions.start({ id });
    for (const p of players) await p.watch(id);
    expect(current(id).seats.map((s) => s.user?.name)).toEqual(['ann', 'ann', 'cat', 'dan']);

    t.time.advance(1_000);
    await send(solo, id, { type: 'move', uci: 'f2f3', ply: 0 });
    t.time.advance(1_000);
    await send(bb, id, { type: 'pick', piece: 'p', ply: 1 });
    await send(bh, id, { type: 'move', uci: 'e7e5', ply: 1 });
    // While White thinks, Black's brain calls the queen ahead.
    await send(bb, id, { type: 'prepick', piece: 'q', ply: 2 });
    t.time.advance(1_000);
    await send(solo, id, { type: 'move', uci: 'g2g4', ply: 2 });
    expect(board(current(id))).toMatchObject({ phase: 'move', pick: 'q' });
    await send(bh, id, { type: 'move', uci: 'd8h4', ply: 3 });

    const end = current(id);
    expect(end).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['black'], reason: 'checkmate' } });
    const game = t.services.games.get(end.gameIds[0]!);
    expect(game).toMatchObject({
      moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
      white: { kind: 'team', name: 'ann', members: [solo.user] },
      replay: { version: 1, start: { solo: 'white' } },
    });
    expect(game?.replay?.moves).toEqual([
      { by: 'white-hand', at: 1_000, move: { kind: 'move', uci: 'f2f3', san: 'f3', piece: 'p' } },
      { by: 'black-brain', at: 2_000, move: { kind: 'pick', piece: 'p' } },
      { by: 'black-hand', at: 2_000, move: { kind: 'move', uci: 'e7e5', san: 'e5', piece: 'p' } },
      { by: 'white-hand', at: 3_000, move: { kind: 'move', uci: 'g2g4', san: 'g4', piece: 'p' } },
      { by: 'black-brain', at: 3_000, move: { kind: 'pick', piece: 'q' } },
      { by: 'black-hand', at: 3_000, move: { kind: 'move', uci: 'd8h4', san: 'Qh4#', piece: 'q' } },
    ]);
  });
});
