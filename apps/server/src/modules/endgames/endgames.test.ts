import { buildTables, drillStars, type EndgameTables, kingBox, probeEndgame, scoreEndgameMoves, uciToMove } from '@rok/rules';
import { DRILL_IDS, ENDGAME_EXERCISES, ENDGAME_SKILL_IDS, SKILL_LEVELS } from '@rok/shared';
import { Chess } from 'chess.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeEngine } from '../../engine/testing';
import { createTestContext, type TestContext } from '../../testing';
import { DRILLS, drillStart } from './drills';
import { tablebaseCache } from './schema';
import { EndgamesService, type EndgamesServiceDeps } from './service';
import { BACKOFF_MS, MAX_QUEUED, TablebaseClient } from './tablebase';
import { THEORY } from './theory';

let tables: EndgameTables;
beforeAll(() => {
  tables = buildTables();
});

/** A seeded random in [0, 1). */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe('theory content', () => {
  it('has 5 levels of 5 exercises per skill', () => {
    for (const skill of ENDGAME_SKILL_IDS) {
      expect(THEORY[skill]).toHaveLength(SKILL_LEVELS);
      for (const level of THEORY[skill]) expect(level.exercises).toHaveLength(ENDGAME_EXERCISES);
    }
  });

  it('gives every king and pawn exercise the result it claims, and arrows that keep it', () => {
    for (const skill of ['key-squares', 'opposition'] as const)
      for (const level of THEORY[skill])
        for (const ex of level.exercises) {
          const black = ex.fen.split(' ')[1] === 'b';
          // White wins (White to move) or Black holds the draw (Black to move).
          expect(probeEndgame(tables, ex.fen)?.outcome, ex.fen).toBe(black ? 'draw' : 'win');
          const moves = scoreEndgameMoves(tables, ex.fen) ?? [];
          // Something to get wrong, else it isn't an exercise.
          expect(moves.some((m) => m.outcome !== (black ? 'draw' : 'win')) || ex.fen.startsWith('k7/8/2K5'), ex.fen).toBe(true);
          if (ex.arrow) expect(moves.find((m) => m.uci === ex.arrow)?.outcome, `${ex.fen} ${ex.arrow}`).toBe(black ? 'draw' : 'win');
        }
  });

  it('only uses legal arrows in the rook endings', () => {
    for (const level of THEORY['rook-endings'])
      for (const ex of level.exercises) {
        const chess = new Chess(ex.fen);
        expect(chess.board().flat().filter(Boolean)).toHaveLength(5);
        if (ex.arrow) expect(() => chess.move(uciToMove(ex.arrow as string))).not.toThrow();
      }
  });
});

describe('drills', () => {
  it.each(DRILL_IDS)('starts %s in a position that fits it', (id) => {
    const view = drillStart(id, tables, seeded(42));
    const probe = probeEndgame(tables, view.fen);
    expect(probe?.outcome).toBe(id === 'hold-draw' ? 'draw' : 'win');
    expect(view).toMatchObject({ id, number: DRILL_IDS.indexOf(id) + 1, player: DRILLS[id].player });
    if (id === 'queen-mate' || id === 'rook-mate') {
      expect(kingBox(view.fen)?.size).toBeGreaterThanOrEqual(16);
      // Perfect play reaches mate within par, so 3 stars are always possible.
      expect(Math.ceil((probe?.plies ?? 99) / 2)).toBeLessThanOrEqual(view.par);
    }
  });

  it('grades by par: the canvas queen mate has 3 stars at 10 moves', () => {
    const par = DRILLS['queen-mate'].par;
    expect(drillStars(true, 10, par)).toBe(3);
    expect(drillStars(true, 16, par)).toBe(2);
    expect(drillStars(true, 30, par)).toBe(1);
    expect(drillStars(false, 8, par)).toBe(0);
  });
});

describe('endgames service', () => {
  let t: TestContext;
  beforeEach(async () => {
    t = await createTestContext();
  });
  afterEach(() => t.close());

  const service = (engine = new FakeEngine(), extra: Partial<EndgamesServiceDeps> = {}) =>
    new EndgamesService({ db: t.services.db, engine, publicUrl: 'https://rok.test', random: seeded(1), tables, ...extra });

  it('plays the longest defense in a queen mate, offline', async () => {
    const engine = new FakeEngine();
    const reply = await service(engine).reply('u1', { fen: '8/8/3k4/8/2Q5/8/8/4K3 b - - 0 1', mode: 'move' });
    const best = Math.max(...(scoreEndgameMoves(tables, '8/8/3k4/8/2Q5/8/8/4K3 b - - 0 1') ?? []).map((m) => m.plies ?? 0));
    const chosen = scoreEndgameMoves(tables, '8/8/3k4/8/2Q5/8/8/4K3 b - - 0 1')?.find((m) => m.uci === reply.move);
    expect(chosen?.plies).toBe(best);
    expect(reply).toMatchObject({ result: 'loss', defense: 'perfect' });
    expect(engine.requests).toHaveLength(0);
  });

  it('hints the fastest mate that shrinks the box most', async () => {
    const fen = '8/8/3k4/8/8/8/2Q5/4K3 w - - 0 1';
    const reply = await service().reply('u1', { fen, mode: 'hint' });
    const moves = scoreEndgameMoves(tables, fen) ?? [];
    const fastest = Math.min(...moves.filter((m) => m.outcome === 'win').map((m) => m.plies ?? 99));
    const box = (uci: string) => kingBox(new Chess(fen).move(uciToMove(uci)).after)?.size ?? 99;
    const smallest = Math.min(...moves.filter((m) => m.plies === fastest).map((m) => box(m.uci)));
    expect(moves.find((m) => m.uci === reply.move)?.plies).toBe(fastest);
    expect(box(reply.move as string)).toBe(smallest);
  });

  it('falls back to the engine without a tablebase, labelled strong defense', async () => {
    const engine = new FakeEngine(() => ({
      bestmove: 'b6b1',
      lines: [{ depth: 20, multipv: 1, score: { cp: 20 }, pv: ['b6b1'], nodes: null }],
    }));
    const reply = await service(engine).reply('u1', { fen: '4k3/R7/1r2P3/3K4/8/8/8/8 b - - 0 1', mode: 'move' });
    expect(reply).toEqual({ move: 'b6b1', result: 'draw', defense: 'strong' });
    expect(engine.requests[0]).toMatchObject({ depth: 20 });
  });

  it('answers the rook endings from the tablebase when set', async () => {
    const calls: string[] = [];
    const fetch = (async (url: string) => {
      calls.push(url);
      return Response.json({ category: 'draw', moves: [{ uci: 'b6b1', category: 'draw' }] });
    }) as unknown as typeof globalThis.fetch;
    const engine = new FakeEngine();
    const s = service(engine, { tablebaseUrl: 'https://tb.test', fetch });
    const fen = '4k3/R7/1r2P3/3K4/8/8/8/8 b - - 0 1';
    expect(await s.reply('u1', { fen, mode: 'move' })).toEqual({ move: 'b6b1', result: 'draw', defense: 'perfect' });
    expect(calls[0]).toBe(`https://tb.test/standard?fen=${encodeURIComponent(fen)}`);
    expect(engine.requests).toHaveLength(0);
  });

  it('rejects positions with too many pieces', async () => {
    await expect(
      service().reply('u1', { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', mode: 'move' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('is reachable through the learn router', async () => {
    const alice = t.signIn('1', 'alice');
    const ex = await alice.api.learn.endgames.exercise({ skill: 'key-squares', level: 1, index: 0 });
    expect(ex).toMatchObject({ result: 'White wins', player: 'white', marks: { good: ['d6', 'e6', 'f6'] } });
    expect(ex.next).toMatch(/^Next exercise: /);
  });
});

describe('tablebase proxy', () => {
  let t: TestContext;
  beforeEach(async () => {
    t = await createTestContext();
  });
  afterEach(() => t.close());

  const FEN = '4k3/R7/1r6/3KP3/8/8/8/8 b - - 0 1';

  it('caches by EPD, asks one at a time and sends a User-Agent', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const agents: string[] = [];
    const first = Promise.withResolvers<void>();
    const fetch = (async (_url: string, init: RequestInit) => {
      agents.push(new Headers(init.headers).get('User-Agent') ?? '');
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      // The first answer waits until the second lookup is queued behind it.
      if (agents.length === 1) await first.promise;
      inFlight--;
      return Response.json({ category: 'win', moves: [{ uci: 'a7a8', category: 'loss' }] });
    }) as unknown as typeof globalThis.fetch;
    const client = new TablebaseClient({ db: t.services.db, url: 'https://tb.test/', publicUrl: 'https://rok.test', fetch });
    const other = '4k3/R7/1r6/4PK2/8/8/8/8 b - - 0 1';
    const pending = Promise.all([client.lookup(FEN), client.lookup(other)]);
    await Promise.resolve();
    first.resolve();
    const [a, b] = await pending;
    expect(maxInFlight).toBe(1);
    expect(a).toEqual({ result: 'win', moves: [{ uci: 'a7a8', result: 'win' }] });
    expect(b?.result).toBe('win');
    // Same position, other move counters: a cache hit.
    await client.lookup(FEN.replace('0 1', '12 40'));
    expect(agents).toEqual(['Rok (https://rok.test)', 'Rok (https://rok.test)']);
  });

  it('backs off a minute after a 429, then asks again', async () => {
    let now = 1_000;
    let status = 429;
    let calls = 0;
    const fetch = (async () => {
      calls++;
      return status === 429 ? new Response('slow down', { status }) : Response.json({ category: 'draw', moves: [] });
    }) as unknown as typeof globalThis.fetch;
    const client = new TablebaseClient({ db: t.services.db, url: 'https://tb.test', publicUrl: 'https://rok.test', fetch, now: () => now });
    expect(await client.lookup(FEN)).toBeNull();
    status = 200;
    now += BACKOFF_MS - 1;
    expect(await client.lookup(FEN)).toBeNull();
    expect(calls).toBe(1);
    now += 1;
    expect(await client.lookup(FEN)).toEqual({ result: 'draw', moves: [] });
    expect(calls).toBe(2);
  });

  it('falls back to the engine when the tablebase is unreachable', async () => {
    const fetch = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof globalThis.fetch;
    const engine = new FakeEngine();
    const s = new EndgamesService({
      db: t.services.db,
      engine,
      tablebaseUrl: 'https://tb.test',
      publicUrl: 'https://rok.test',
      fetch,
      tables,
    });
    const reply = await s.reply('u1', { fen: FEN, mode: 'move' });
    expect(reply.defense).toBe('strong');
    expect(engine.requests).toHaveLength(1);
  });

  it('keeps the cache under its cap, dropping the oldest answers', async () => {
    let now = 0;
    const fetch = (async () => Response.json({ category: 'draw', moves: [] })) as unknown as typeof globalThis.fetch;
    const client = new TablebaseClient({
      db: t.services.db,
      url: 'https://tb.test',
      publicUrl: 'https://rok.test',
      fetch,
      now: () => now,
      maxCacheRows: 10,
    });
    for (let i = 0; i < 12; i++) {
      now = i;
      await client.lookup(`8/8/8/8/8/8/8/K${i} w - - 0 1`);
    }
    const epds = t.services.db
      .select()
      .from(tablebaseCache)
      .all()
      .map((r) => r.epd);
    expect(epds).toHaveLength(10);
    expect(epds).not.toContain('8/8/8/8/8/8/8/K0 w - -');
    expect(epds).not.toContain('8/8/8/8/8/8/8/K1 w - -');
    expect(epds).toContain('8/8/8/8/8/8/8/K11 w - -');
  });

  it('calls the API only within the caller’s quota and a bounded queue', async () => {
    let calls = 0;
    const gate = Promise.withResolvers<void>();
    const fetch = (async () => {
      calls++;
      await gate.promise;
      return Response.json({ category: 'draw', moves: [] });
    }) as unknown as typeof globalThis.fetch;
    const client = new TablebaseClient({ db: t.services.db, url: 'https://tb.test', publicUrl: 'https://rok.test', fetch });
    // Out of quota: no call, the engine will answer.
    expect(await client.lookup(FEN, () => false)).toBeNull();
    expect(calls).toBe(0);

    const waiting = Array.from({ length: MAX_QUEUED }, (_, i) => client.lookup(`8/8/8/8/8/8/8/K${i} w - - 0 1`));
    expect(await client.lookup(FEN)).toBeNull();
    gate.resolve();
    await Promise.all(waiting);
    expect(calls).toBe(MAX_QUEUED);

    // Cached answers don't touch the quota.
    let asked = 0;
    expect(await client.lookup('8/8/8/8/8/8/8/K0 w - - 3 9', () => ++asked > 0)).toEqual({ result: 'draw', moves: [] });
    expect(asked).toBe(0);
  });

  it('charges each user’s tablebase quota on cache misses only', async () => {
    const fetch = (async () => Response.json({ category: 'draw', moves: [] })) as unknown as typeof globalThis.fetch;
    const engine = new FakeEngine();
    const s = new EndgamesService({
      db: t.services.db,
      engine,
      tablebaseUrl: 'https://tb.test',
      publicUrl: 'https://rok.test',
      fetch,
      tables,
      limits: { take: (name, key) => name === 'tablebase' && key !== 'greedy' },
    });
    expect((await s.reply('greedy', { fen: FEN, mode: 'move' })).defense).toBe('strong');
    expect((await s.reply('u1', { fen: FEN, mode: 'move' })).defense).toBe('perfect');
    // Now cached: the out-of-quota user gets it too.
    expect((await s.reply('greedy', { fen: FEN, mode: 'move' })).defense).toBe('perfect');
  });
});
