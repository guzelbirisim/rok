import { replayMoves, START_FEN } from '@chessdc/rules';
import { afterEach, describe, expect, it } from 'vitest';
import { EngineBusyError } from './engine';
import { EnginePool, type EnginePoolOptions } from './pool';

const SCRIPTED = new URL('./testing-worker.ts', import.meta.url);
const pools: EnginePool[] = [];

function scriptedPool(options: EnginePoolOptions = {}): EnginePool {
  const pool = new EnginePool({ workerUrl: SCRIPTED, ...options });
  pools.push(pool);
  return pool;
}

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.close()));
});

describe('EnginePool (scripted worker)', () => {
  it('answers queued searches in order on a single engine', async () => {
    const pool = scriptedPool({ size: 1 });
    const results = await Promise.all(['slow', 'a', 'b'].map((fen) => pool.search({ fen, depth: 1 })));
    expect(results.map((r) => r.bestmove)).toEqual(['slow', 'a', 'b']);
    expect(results[0]?.lines).toEqual([{ depth: 1, multipv: 1, score: { cp: 7 }, pv: ['slow'], nodes: null }]);
  });

  it('skips a search aborted while queued and stops one aborted while running', async () => {
    const pool = scriptedPool({ size: 1 });
    const running = new AbortController();
    const queued = new AbortController();
    const hang = pool.search({ fen: 'hang' }, { signal: running.signal });
    const skipped = pool.search({ fen: 'x' }, { signal: queued.signal });
    const after = pool.search({ fen: 'after' });
    queued.abort(new Error('not needed'));
    await expect(skipped).rejects.toThrow('not needed');
    running.abort(new Error('player left'));
    await expect(hang).rejects.toThrow('player left');
    expect((await after).bestmove).toBe('after');
  });

  it('rejects an already aborted request without queueing it', async () => {
    const pool = scriptedPool();
    await expect(pool.search({ fen: 'a' }, { signal: AbortSignal.abort(new Error('gone')) })).rejects.toThrow('gone');
  });

  it('replaces an engine that crashes', async () => {
    const pool = scriptedPool({ size: 1 });
    const crash = pool.search({ fen: 'crash' });
    const next = pool.search({ fen: 'next' });
    await expect(crash).rejects.toThrow('exit code 3');
    expect((await next).bestmove).toBe('next');
  });

  it('restarts an engine that stops responding', async () => {
    const pool = scriptedPool({ size: 1, searchGraceMs: 100 });
    await expect(pool.search({ fen: 'hang' })).rejects.toThrow('stopped responding');
    expect((await pool.search({ fen: 'fine' })).bestmove).toBe('fine');
  });

  it('runs searches side by side on a pool of two', async () => {
    const pool = scriptedPool({ size: 2, searchGraceMs: 2000 });
    const stop = new AbortController();
    const hang = pool.search({ fen: 'hang' }, { signal: stop.signal });
    expect((await pool.search({ fen: 'free' })).bestmove).toBe('free');
    stop.abort(new Error('done'));
    await expect(hang).rejects.toThrow('done');
  });

  it('rejects pending and new work after close', async () => {
    const pool = scriptedPool({ size: 1 });
    const hang = expect(pool.search({ fen: 'hang' })).rejects.toThrow('shut down');
    const queued = expect(pool.search({ fen: 'q' })).rejects.toThrow('shut down');
    await pool.close();
    await hang;
    await queued;
    await expect(pool.search({ fen: 'late' })).rejects.toThrow('shut down');
  });

  it('serves waiting owners round-robin so one busy owner cannot starve another', async () => {
    const pool = scriptedPool({ size: 1 });
    const stop = new AbortController();
    const hang = pool.search({ fen: 'hang' }, { signal: stop.signal, owner: 'vote:1' });
    const served: string[] = [];
    const queue = (fen: string, owner: string) => pool.search({ fen }, { owner }).then((r) => served.push(r.bestmove!));
    const all = Promise.all([queue('a1', 'vote:1'), queue('a2', 'vote:1'), queue('a3', 'vote:1'), queue('b1', 'daily:bob')]);
    stop.abort(new Error('done'));
    await expect(hang).rejects.toThrow('done');
    await all;
    expect(served).toEqual(['a1', 'b1', 'a2', 'a3']);
  });

  it('turns work away when the queue is full, overall or for one owner', async () => {
    const pool = scriptedPool({ size: 1, maxQueued: 2, maxQueuedPerOwner: 1 });
    const stop = new AbortController();
    const hang = pool.search({ fen: 'hang' }, { signal: stop.signal });
    const first = pool.search({ fen: 'a' }, { owner: 'a' });
    await expect(pool.search({ fen: 'a2' }, { owner: 'a' })).rejects.toBeInstanceOf(EngineBusyError);
    const second = pool.search({ fen: 'b' }, { owner: 'b' });
    await expect(pool.search({ fen: 'c' }, { owner: 'c' })).rejects.toThrow('The computer is busy right now');
    stop.abort(new Error('done'));
    await expect(hang).rejects.toThrow('done');
    expect([(await first).bestmove, (await second).bestmove]).toEqual(['a', 'b']);
  });

  it('gives up on a search that waits too long for an engine', async () => {
    const pool = scriptedPool({ size: 1, maxWaitMs: 50 });
    // Start the engine first, so only the busy search below waits.
    await pool.search({ fen: 'warm' });
    const stop = new AbortController();
    const hang = pool.search({ fen: 'hang' }, { signal: stop.signal });
    await expect(pool.search({ fen: 'late' })).rejects.toBeInstanceOf(EngineBusyError);
    stop.abort(new Error('done'));
    await expect(hang).rejects.toThrow('done');
    expect((await pool.search({ fen: 'next' })).bestmove).toBe('next');
  });
});

describe('EnginePool (Stockfish)', () => {
  it('searches and picks legal moves without blocking the event loop', { timeout: 30_000 }, async () => {
    const pool = new EnginePool({ size: 1 });
    pools.push(pool);
    let ticks = 0;
    // A real interval: it only fires if the main thread stays free while the worker searches.
    const ticker = setInterval(() => ticks++, 5);
    try {
      const result = await pool.search({ fen: START_FEN, depth: 10, multipv: 2 });
      expect(result.lines).toHaveLength(2);
      expect(result.lines[0]?.depth).toBe(10);
      expect(() => replayMoves(START_FEN, [result.bestmove!])).not.toThrow();

      // White mates in one with Qh5xf7.
      const scholar = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
      const mate = await pool.search({ fen: scholar, depth: 6 });
      expect(mate.bestmove).toBe('h5f7');
      expect(mate.lines[0]?.score).toEqual({ mate: 1 });
      expect(await pool.chooseMove(scholar, 8)).toBe('h5f7');
      const weak = await pool.chooseMove(START_FEN, 1, { random: () => 0.5 });
      expect(() => replayMoves(START_FEN, [weak!])).not.toThrow();
    } finally {
      clearInterval(ticker);
    }
    expect(ticks).toBeGreaterThan(0);
  });
});
