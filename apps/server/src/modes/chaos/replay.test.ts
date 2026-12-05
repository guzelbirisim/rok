import { chaos } from '@rok/rules';
import type { ChaosConfig, ChaosDuelView, ChaosMutators, ChaosReplay, GameRecord, SessionView } from '@rok/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from '../../sessions/testing';
import { coreReplay } from './core';

let t: LiveTestContext;

afterEach(() => t?.close());

const MOVE_MS = 1500;

const config = (mutators: ChaosMutators): ChaosConfig => ({
  mutators,
  timeControl: { initialMs: 300_000, incrementMs: 0 },
  color: 'white',
});

async function start(cfg: ChaosConfig) {
  t = await createLiveTestContext();
  const alice = t.signIn('1', 'alice');
  const bob = t.signIn('2', 'bob');
  await alice.join();
  await bob.join();
  const challenge = await alice.api.lobby.challenge({ room: ROOM, to: bob.id, setup: { mode: 'chaos', config: cfg } });
  const { sessionId: id } = await bob.api.lobby.accept({ id: challenge.id });
  return { alice, bob, id };
}

const sessionView = (id: string, p?: Player | null): SessionView => t.services.sessions.view(id, p?.user ?? null);

function duel(id: string, p?: Player | null): ChaosDuelView {
  const view = sessionView(id, p);
  if (view.mode !== 'chaos' || !view.game) throw new Error('No chaos duel in this view');
  return view.game;
}

const send = (p: Player, id: string, command: Parameters<Player['api']['sessions']['command']>[0]['command']) =>
  p.api.sessions.command({ id, rev: sessionView(id).rev, command });

/**
 * Plays up to `limit` moves, each after MOVE_MS, from the mover's own (possibly fogged) view: a drop
 * first, then a capture, else the first legal move. Deterministic, and it reaches drops and explosions.
 */
async function playOut(alice: Player, bob: Player, id: string, limit: number): Promise<string[]> {
  const played: string[] = [];
  for (let i = 0; i < limit; i++) {
    const turn = duel(id).board?.turn;
    if (!turn) break;
    const mover = turn === 'white' ? alice : bob;
    const view = duel(id, mover);
    const moves = view.board?.moves ?? [];
    const move = moves.find((m) => m.drop) ?? moves.find((m) => m.captures?.length) ?? moves[0];
    if (!move) break;
    t.time.advance(MOVE_MS);
    await send(mover, id, { type: 'move', id: move.id, ply: view.ply });
    played.push(move.id);
  }
  if (duel(id).phase !== 'over') await send(alice, id, { type: 'resign' });
  return played;
}

function storedReplay(id: string): { record: GameRecord; replay: ChaosReplay } {
  const record = t.services.games.get(sessionView(id).gameIds[0]!);
  if (!record?.replay) throw new Error('No replay stored');
  return { record, replay: record.replay as ChaosReplay };
}

/** The game the replay rebuilds, move by move, as the web replay does. */
function rebuild(replay: ChaosReplay): chaos.ChaosGame {
  let game = chaos.newGame(replay.start.config, replay.start.placements ?? undefined);
  for (const { move } of replay.moves) {
    const found = chaos.findMove(game, move);
    if (!found) throw new Error(`Replay move ${move} is not legal`);
    game = chaos.play(game, found);
  }
  return game;
}

/** The finished game's board as everyone sees it once it's over (fog lifted). */
const finalBoard = (id: string) => duel(id).board?.board;

describe('chaos duel replays', () => {
  it('stores a Guests + Atomic game that rebuilds to the same final position, explosions included', async () => {
    const { alice, bob, id } = await start(config({ variant: 'atomic', guests: true, fog: false, draft: false }));
    const played = await playOut(alice, bob, id, 60);
    const { record, replay } = storedReplay(id);

    expect(replay.version).toBe(1);
    expect(replay.start.config.swaps.length).toBeGreaterThan(0);
    expect(replay.start.placements).toBeNull();
    expect(replay.moves.map((m) => m.move)).toEqual(played);
    expect(replay.moves.map((m) => m.by)).toEqual(played.map((_, i) => (i % 2 === 0 ? 'white' : 'black')));
    expect(replay.moves.map((m) => m.at)).toEqual(played.map((_, i) => (i + 1) * MOVE_MS));
    // The record keeps its engine moves and FEN for older readers.
    expect(record.moves).toEqual(played);

    const rebuilt = rebuild(replay);
    expect(chaos.viewFor(rebuilt, null).board).toBe(finalBoard(id));
    // At least one capture blew up more than the captured piece.
    const counts = [chaos.newGame(replay.start.config)];
    for (const { move } of replay.moves) counts.push(chaos.play(counts.at(-1)!, chaos.findMove(counts.at(-1)!, move)!));
    const pieces = (g: chaos.ChaosGame) => g.position.board.filter(Boolean).length;
    expect(counts.some((g, i) => i > 0 && pieces(counts[i - 1]!) - pieces(g) > 1)).toBe(true);
  });

  it('stores Crazyhouse drops', async () => {
    const { alice, bob, id } = await start(config({ variant: 'crazyhouse', guests: false, fog: false, draft: false }));
    const played = await playOut(alice, bob, id, 40);
    const { replay } = storedReplay(id);
    expect(played.some((m) => m.includes('@'))).toBe(true);
    expect(chaos.viewFor(rebuild(replay), null).board).toBe(finalBoard(id));
  });

  it('stores drafted armies and fog games, and rebuilds them exactly', async () => {
    const { alice, bob, id } = await start(config({ variant: 'standard', guests: true, fog: true, draft: true }));
    await send(alice, id, { type: 'buy', purchase: { a: 1, m: 2 } });
    const placement = chaos.autoPlace({ a: 1, m: 2 }).map((p) => (p.kind === 'a' ? { ...p, lane: 0 } : p));
    await send(alice, id, { type: 'place', placement });
    await send(alice, id, { type: 'ready', ready: true });
    await send(bob, id, { type: 'buy', purchase: { q: 2, n: 1 } });
    await send(bob, id, { type: 'ready', ready: true });
    expect(duel(id).phase).toBe('play');

    await playOut(alice, bob, id, 30);
    const { replay } = storedReplay(id);
    expect(replay.start.config).toMatchObject({ fog: true, draft: true });
    // Alice's own placement, with her spare points spent on new pieces after it.
    expect(replay.start.placements?.white?.slice(0, placement.length)).toEqual(placement);
    expect(replay.start.placements?.black?.filter((p) => p.kind === 'q')).toHaveLength(2);
    expect(chaos.viewFor(rebuild(replay), null).board).toBe(finalBoard(id));
  });

  it('keeps no replay for a drafted game that began before armies were kept', () => {
    const base = chaos.createConfig({ variant: 'standard', guests: false, fog: false, draft: true }, { format: 'duel', seed: 1 });
    const placements = { white: chaos.autoPlace({ q: 1 }), black: chaos.autoPlace({ q: 1 }) };
    const core = {
      config: base,
      rolled: false,
      seed: 1,
      draft: null,
      game: chaos.newGame(base, placements),
      startFen: null,
      auto: [],
      moveTimes: [],
      turnStartedAt: 0,
      end: null,
    };
    expect(coreReplay(core)).toBeNull();
    expect(coreReplay({ ...core, placements })?.start.placements).toEqual(placements);
  });

  it('still loads records stored without a replay', async () => {
    t = await createLiveTestContext();
    const alice = t.signIn('1', 'alice');
    const fen = chaos.toFen(
      chaos.newGame(chaos.createConfig({ variant: 'atomic', guests: true, fog: false, draft: false }, { format: 'duel', seed: 3 })),
    );
    const old = t.services.games.record({
      mode: 'chaos',
      origin: 'live',
      white: { kind: 'user', user: alice.user },
      black: { kind: 'external', name: 'Empty seat' },
      timeControl: null,
      initialFen: fen,
      moves: ['e2e4'],
      moveTimes: [1000],
      result: '1-0',
      termination: 'resign',
      source: null,
      sessionId: 'old-session',
      guildId: null,
      createdAt: 1,
      endedAt: 2,
      meta: { chaos: { variant: 'atomic', guests: true, fog: false, draft: false, label: 'Chaos · Guests + Atomic', reason: 'resign' } },
    });
    const loaded = t.services.games.get(old.id);
    expect(loaded).toMatchObject({ moves: ['e2e4'], initialFen: fen });
    expect(loaded?.replay).toBeUndefined();
    expect(t.services.games.listForUser(alice.id, 10).games[0]).toMatchObject({ id: old.id, moveCount: 1 });
  });

  it('counts replay moves in the history list', async () => {
    const { alice, bob, id } = await start(config({ variant: 'standard', guests: false, fog: false, draft: false }));
    const played = await playOut(alice, bob, id, 6);
    expect(t.services.games.listForUser(alice.id, 10).games[0]?.moveCount).toBe(played.length);
  });
});
