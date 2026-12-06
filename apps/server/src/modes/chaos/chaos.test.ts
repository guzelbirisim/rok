import { chaos } from '@rok/rules';
import { CHAOS_VARIANTS, type ChaosConfig, type ChaosDuelView, type ChaosMutators, type SessionView } from '@rok/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { watchGameOf } from '../../sessions/boards';
import { KEEP_PLAYING_MS, RECONNECT_GRACE_MS } from '../../sessions/service';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from '../../sessions/testing';
import { modes } from '..';
import { chaosMode } from './mode';

let t: LiveTestContext;

afterEach(() => t?.close());

const MUTATORS: ChaosMutators = { variant: 'standard', guests: false, fog: false, draft: false };

const config = (mutators: ChaosConfig['mutators'], timeControl: ChaosConfig['timeControl'] = null): ChaosConfig => ({
  mutators,
  timeControl,
  color: 'white',
});

/** Chaos Duel starting from an 8x8 FEN instead of the rolled setup, to reach endings quickly. */
function chaosFrom(fen: string, mutators: Partial<ChaosMutators>): typeof chaosMode {
  return {
    ...chaosMode,
    init(cfg, occupied, ctx) {
      const game = chaos.fromFen(fen, mutators);
      return { ...chaosMode.init(cfg, occupied, ctx), config: game.config, game, startFen: fen };
    },
  };
}

const sessionView = (id: string, p?: Player | null): SessionView => t.services.sessions.view(id, p?.user ?? null);

function duel(view: SessionView): ChaosDuelView {
  if (view.mode !== 'chaos' || !view.game) throw new Error('No chaos duel in this view');
  return view.game;
}

const game = (id: string, p?: Player | null) => duel(sessionView(id, p));

/** Alice (white) and Bob (black) playing an accepted Chaos challenge, both watching; Carol is in the room watching too. */
async function start(cfg: ChaosConfig, override?: typeof chaosMode) {
  t = await createLiveTestContext(override ? { modes: { ...modes, chaos: override } } : {});
  const alice = t.signIn('1', 'alice');
  const bob = t.signIn('2', 'bob');
  const carol = t.signIn('3', 'carol');
  await alice.join();
  await bob.join();
  await carol.join();
  const challenge = await alice.api.lobby.challenge({ room: ROOM, to: bob.id, setup: { mode: 'chaos', config: cfg } });
  const { sessionId: id } = await bob.api.lobby.accept({ id: challenge.id });
  await alice.watch(id);
  await bob.watch(id);
  return { alice, bob, carol, id };
}

const send = (p: Player, id: string, command: Parameters<Player['api']['sessions']['command']>[0]['command']) =>
  p.api.sessions.command({ id, rev: sessionView(id).rev, command });

async function play(white: Player, black: Player, id: string, ids: string[]) {
  for (const moveId of ids) {
    const g = game(id);
    const mover = g.board?.turn === 'white' ? white : black;
    await send(mover, id, { type: 'move', id: moveId, ply: g.ply });
  }
}

const piecesOf = (board: string, army: string) =>
  chaos.decodeBoard(chaos.BOARD_8, board).filter((c) => c && c !== 'fog' && c.army === army).length;

describe('chaos duel', () => {
  it('mirrors the engine variant list', () => {
    expect(CHAOS_VARIANTS).toEqual(chaos.CHAOS_VARIANTS);
  });

  it('keeps each draft secret and auto-completes whoever is not ready when the 60 s run out', async () => {
    const { alice, bob, carol, id } = await start(
      config({ ...MUTATORS, guests: true, draft: true }, { initialMs: 60_000, incrementMs: 0 }),
    );
    const started = t.time.now();
    expect(game(id, alice)).toMatchObject({ phase: 'draft', board: null, draft: { deadlineAt: started + 60_000, budget: 39 } });

    await send(alice, id, { type: 'buy', purchase: { a: 1, m: 2 } });
    const placement = chaos.autoPlace({ a: 1, m: 2 }).map((p) => (p.kind === 'a' ? { ...p, lane: 0 } : p));
    await send(alice, id, { type: 'place', placement });
    await expect(send(alice, id, { type: 'buy', purchase: { a: 4 } })).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const white = (p: Player | null) => game(id, p).draft?.armies.find((a) => a.army === 'white');
    expect(white(alice)).toMatchObject({ hidden: false, purchase: { a: 1, m: 2 }, placement });
    expect(white(bob)).toEqual({ army: 'white', ready: false, hidden: true, purchase: null, placement: null });
    expect(white(null)).toMatchObject({ hidden: true, purchase: null });
    // A spectator in the room too: it could be Bob's second account.
    expect(white(carol)).toMatchObject({ hidden: true, purchase: null });
    // No clock runs during the draft, and nobody can give time yet.
    expect(sessionView(id).clocks).toMatchObject({ white: { running: false }, black: { running: false } });
    expect(sessionView(id, alice).giveTimeTo).toBeNull();
    await expect(alice.api.sessions.giveTime({ id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    t.time.advance(59_999);
    expect(game(id).phase).toBe('draft');
    t.time.advance(1);
    const board = game(id, carol).board!;
    expect(game(id).phase).toBe('play');
    expect(sessionView(id, alice).giveTimeTo).toBe('black');
    // Alice's 16 points were topped up to 39 around her own placement; Bob drafted nothing and got the standard army.
    const topped = chaos.autoComplete({ a: 1, m: 2 });
    expect(piecesOf(board.board, 'white')).toBe(1 + chaos.purchaseCount(topped));
    expect(chaos.decodeBoard(chaos.BOARD_8, board.board)[0]).toEqual({ army: 'white', kind: 'a' });
    expect(piecesOf(board.board, 'black')).toBe(16);
  });

  it('starts as soon as both sides are ready', async () => {
    const { alice, bob, id } = await start(config({ ...MUTATORS, draft: true }));
    await send(alice, id, { type: 'buy', purchase: { q: 4 } });
    await send(alice, id, { type: 'ready', ready: true });
    expect(game(id, bob).draft?.armies.map((a) => a.ready)).toEqual([true, false]);
    // Changing your army takes your ready back.
    await send(alice, id, { type: 'buy', purchase: { q: 3 } });
    await send(bob, id, { type: 'ready', ready: true });
    expect(game(id).phase).toBe('draft');
    await send(alice, id, { type: 'ready', ready: true });
    expect(game(id, alice)).toMatchObject({ phase: 'play', draft: null });
    // Ready spends what's left: Alice's 12 spare points were topped up around her three queens, and
    // Bob, who tapped Ready without buying, plays the standard army instead of a lone king.
    const white: Record<string, number> = {};
    for (const c of chaos.decodeBoard(chaos.BOARD_8, game(id, alice).board!.board)) {
      if (c && c !== 'fog' && c.army === 'white' && c.kind !== 'k') white[c.kind] = (white[c.kind] ?? 0) + 1;
    }
    expect(white).toEqual(chaos.autoComplete({ q: 3 }));
    expect(chaos.purchaseCost(chaos.autoComplete({ q: 3 }))).toBe(chaos.DRAFT_BUDGET);
    expect(piecesOf(game(id, alice).board!.board, 'black')).toBe(16);
  });

  it('never shows the fog to a player, a spectator, an anonymous viewer or the room feed while playing', async () => {
    const { alice, bob, carol, id } = await start(config({ ...MUTATORS, fog: true }));
    expect(game(id, bob).board).toMatchObject({ fogged: true, viewer: 'black' });
    expect(piecesOf(game(id, bob).board!.board, 'white')).toBe(0);

    await play(alice, bob, id, ['e2e4']);
    const seen = game(id, bob);
    expect(seen.moves).toEqual([{ army: 'white', san: '?', auto: false }]);
    expect(seen.board?.lastMove).toEqual({ from: null, to: null });
    expect(piecesOf(seen.board!.board, 'white')).toBe(0);
    expect(seen.board?.moves.length).toBeGreaterThan(0);
    expect(game(id, alice).moves[0]?.san).toBe('e4');

    const anonymous = game(id, null);
    expect(anonymous.board?.board.replaceAll(/[?/]/g, '')).toBe('');
    expect(anonymous.moves[0]?.san).toBe('?');
    expect(anonymous.board?.moves).toEqual([]);
    expect(watchGameOf(t.services.sessions.view(id, null)).boards).toEqual([]);
    // Spectators in the room see no pieces either (any of them could be a player's second account)...
    expect(game(id, carol).board).toMatchObject({ fogged: true });
    expect(game(id, carol).board?.board.replaceAll(/[?/]/g, '')).toBe('');
    expect(game(id, carol).moves[0]?.san).toBe('?');

    await send(bob, id, { type: 'resign' });
    const end = game(id, bob);
    expect(end).toMatchObject({ phase: 'over', board: { fogged: false } });
    expect(end.moves[0]?.san).toBe('e4');
    // ...until it's over.
    expect(game(id, carol).board).toMatchObject({ fogged: false });
    expect(piecesOf(game(id, carol).board!.board, 'white')).toBe(16);
  });

  it('shows a non-fog duel as a mini board with guest letters in the room feed', async () => {
    const { alice, bob, id } = await start(config(MUTATORS), chaosFrom('4k3/8/8/8/8/8/8/A3K3 w - - 0 1', {}));
    await play(alice, bob, id, ['a1a2']);
    const mini = watchGameOf(t.services.sessions.view(id, null));
    expect(mini?.boards).toEqual([
      expect.objectContaining({ fen: '4k3/8/8/8/8/8/A7/4K3 w - - 0 1', lastMove: { from: 'a1', to: 'a2' }, turn: 'black', check: false }),
    ]);
  });

  const endings: [string, string, Partial<ChaosMutators>, string[], string, string[]][] = [
    ['checkmate', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', {}, ['f2f3', 'e7e5', 'g2g4', 'd8h4'], 'checkmate', ['black']],
    ['king of the hill', '7k/8/8/8/8/4K3/8/8 w - - 0 1', { variant: 'koth' }, ['e3e4'], 'king-of-the-hill', ['white']],
    ['three-check', '4k3/8/8/8/8/8/8/R3K3 w - - 1+3 0 1', { variant: 'threeCheck' }, ['a1a8'], 'three-checks', ['white']],
    ['atomic', '4k3/4p3/8/8/8/8/8/4R1K1 w - - 0 1', { variant: 'atomic' }, ['e1e7'], 'explosion', ['white']],
    ['antichess', 'r7/8/8/8/8/8/8/R7 w - - 0 1', { variant: 'antichess' }, ['a1a8'], 'lost-every-piece', ['black']],
    ['horde', '4k3/8/8/8/4P3/2n5/8/8 b - - 0 1', { variant: 'horde' }, ['c3e4'], 'horde-captured', ['black']],
    ['crazyhouse drop mate', 'k7/8/1K6/8/8/8/8/8[Q] w - - 0 1', { variant: 'crazyhouse' }, ['Q@b7'], 'checkmate', ['white']],
    ['fog king capture', 'k7/8/8/8/8/8/8/K6Q w - - 0 1', { fog: true }, ['h1a8'], 'king-captured', ['white']],
  ];

  it.each(endings)('ends the session on %s and records it with its mutators', async (_name, fen, mutators, moves, reason, winners) => {
    const { alice, bob, id } = await start(config({ ...MUTATORS, ...mutators }), chaosFrom(fen, mutators));
    await play(alice, bob, id, moves);
    const end = sessionView(id);
    expect(end).toMatchObject({ status: 'finished', result: { kind: 'win', winners, reason } });
    const record = t.services.games.get(end.gameIds[0]!);
    expect(record).toMatchObject({
      mode: 'chaos',
      initialFen: fen,
      moves,
      result: winners[0] === 'white' ? '1-0' : '0-1',
      meta: { chaos: { variant: mutators.variant ?? 'standard', reason } },
    });
  });

  it('labels records like the history row and maps a draw by agreement', async () => {
    const { alice, bob, id } = await start(config({ variant: 'atomic', guests: false, fog: true, draft: false }));
    await play(alice, bob, id, ['e2e4', 'e7e5']);
    await send(alice, id, { type: 'draw', action: 'offer' });
    await send(bob, id, { type: 'draw', action: 'accept', offerId: game(id).drawOfferId! });
    const end = sessionView(id);
    expect(end.result).toEqual({ kind: 'draw', winners: [], reason: 'agreement' });
    expect(t.services.games.get(end.gameIds[0]!)).toMatchObject({
      result: '1/2-1/2',
      termination: 'agreement',
      meta: { chaos: { label: 'Chaos · Atomic + Fog', fog: true } },
    });
    expect(t.services.games.listForUser(alice.id, 10).games[0]?.meta?.chaos?.label).toBe('Chaos · Atomic + Fog');
  });

  it('aborts without a record during the draft and before both sides moved, but not after', async () => {
    const { bob, id } = await start(config({ ...MUTATORS, draft: true }));
    expect(game(id).canAbort).toBe(true);
    await send(bob, id, { type: 'abort' });
    expect(sessionView(id)).toMatchObject({ status: 'aborted', result: { kind: 'aborted' }, gameIds: [] });
    await t.close();

    const next = await start(config(MUTATORS));
    await play(next.alice, next.bob, next.id, ['e2e4', 'e7e5']);
    await expect(send(next.alice, next.id, { type: 'abort' })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('rolls the dice on the server when asked', async () => {
    const { id } = await start(config('roll'));
    const view = game(id);
    expect(view.rolled).toBe(true);
    expect(chaos.validateMutators(view.config, 'duel')).toBeNull();
    expect(view.label.length).toBeGreaterThan(0);
  });

  it('lets the winner of a flag keep playing, and players give time', async () => {
    const { alice, bob, id } = await start(config(MUTATORS, { initialMs: 60_000, incrementMs: 0 }));
    expect(sessionView(id, alice).giveTimeTo).toBe('black');
    await play(alice, bob, id, ['e2e4', 'e7e5', 'g1f3']);
    t.time.advance(60_000);
    expect(sessionView(id)).toMatchObject({ status: 'active', flagPending: { flagged: 'black', decidedBy: ['white'] } });
    await alice.api.sessions.decideFlag({ id, keep: true });
    expect(sessionView(id)).toMatchObject({ flagPending: null, clocks: { black: { remainingMs: KEEP_PLAYING_MS, running: true } } });
    await play(alice, bob, id, ['b8c6']);
    await bob.api.sessions.giveTime({ id });
    expect(sessionView(id).clocks?.white?.remainingMs).toBe(90_000);
  });

  it('resumes mid-draft and mid-game after a restart without charging the downtime', async () => {
    const { alice, bob, id } = await start(config({ ...MUTATORS, draft: true }, { initialMs: 60_000, incrementMs: 0 }));
    await send(alice, id, { type: 'buy', purchase: { q: 1 } });
    t.time.advance(20_000);
    await t.restart(30_000);
    t.time.advance(RECONNECT_GRACE_MS);
    // 40 s of the draft are left after the 30 s down.
    expect(game(id, alice)).toMatchObject({ phase: 'draft', draft: { deadlineAt: t.time.now() + 40_000 } });
    expect(game(id, alice).draft?.armies[0]?.purchase).toEqual({ q: 1 });
    t.time.advance(40_000);
    expect(game(id).phase).toBe('play');

    await play(alice, bob, id, ['e2e4', 'e7e5']);
    t.time.advance(10_000);
    await t.restart(60_000, { crash: true });
    await play(alice, bob, id, ['g1f3']);
    expect(game(id, alice).moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(sessionView(id).clocks?.white?.remainingMs).toBeGreaterThan(40_000);
  });
});
