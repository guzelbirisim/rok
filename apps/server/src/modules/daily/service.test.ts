import { aiLevel, type EngineScore, replayMoves, type SearchRequest, type SearchResult } from '@chessdc/rules';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EngineBusyError } from '../../engine/engine';
import { FakeEngine, firstLegalMove } from '../../engine/testing';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { EVAL_BUCKETS, WEEKDAY_RAMP } from './schedule';
import { dailyAttempts } from './schema';
import { DailyService } from './service';

const HOUR = 3_600_000;
/** Monday 7 December 2026, noon UTC: daily #7. */
const MONDAY_NOON = Date.UTC(2026, 11, 7, 12);

/** White to move mates with Ra8; the black b-pawn gives the computer harmless moves. */
const BACK_RANK = '6k1/1p3ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
/** White's Qc7 stalemates. */
const STALEMATE_TRAP = 'k7/8/1Q6/8/8/8/8/7K w - - 0 1';
/** After any quiet white move, black mates with Rd1. */
const BACK_RANK_AGAINST = '3r2k1/8/8/PPP5/8/8/6PP/7K w - - 0 1';

let t: TestContext;
let clock: number;
let engine: FakeEngine;
/** The computer's view of its own position in resignation checks. */
let judgeScore: EngineScore;
/** Moves the computer plays when legal, in order of preference. */
let preferred: string[];

function isLegal(req: SearchRequest, uci: string): boolean {
  try {
    replayMoves(req.fen, [...(req.moves ?? []), uci]);
    return true;
  } catch {
    return false;
  }
}

function respond(req: SearchRequest): SearchResult {
  // Resignation checks run without a time limit; level searches always have one.
  if (req.movetime === undefined) return { bestmove: null, lines: [{ depth: 10, multipv: 1, score: judgeScore, pv: [], nodes: null }] };
  const pick = preferred.find((m) => isLegal(req, m)) ?? firstLegalMove(req).bestmove;
  return { bestmove: pick, lines: pick ? [{ depth: 1, multipv: 1, score: { cp: 0 }, pv: [pick], nodes: null }] : [] };
}

/** Serves `fen` on every day of the week. */
function useDaily(fen: string, options: { leaderboardSize?: number } = {}): void {
  const positions = EVAL_BUCKETS.map((b) => ({ id: `p${b.bucket}`, fen, color: 'white' as const, eval: b.minCp, bucket: b.bucket }));
  t.services.daily = new DailyService({ ...t.services, engine, now: () => clock, positions, ...options });
}

/** Plays moves in the player's attempt in progress (today's, or an unfinished earlier one). */
async function play(player: TestUser, ...moves: string[]) {
  const today = await player.api.daily.today();
  const attempt = today.myAttempt?.status === 'playing' ? today.myAttempt : today.unfinished;
  if (!attempt) throw new Error('No attempt in progress');
  let result = await player.api.daily.move({ number: attempt.number, uci: moves[0]!, ply: attempt.moves.length });
  for (const uci of moves.slice(1)) result = await player.api.daily.move({ number: attempt.number, uci, ply: result.moves.length });
  return result;
}

beforeEach(async () => {
  t = await createTestContext();
  clock = MONDAY_NOON;
  engine = new FakeEngine(respond);
  judgeScore = { cp: 0 };
  preferred = ['b7b6', 'b6b5', 'b5b4', 'b4b3'];
  useDaily(BACK_RANK);
});

afterEach(() => t.close());

describe('daily.today', () => {
  it('shows the challenge to signed-out visitors', async () => {
    const today = await t.anon.daily.today();
    expect(today).toMatchObject({
      number: 7,
      date: '2026-12-07',
      fen: BACK_RANK,
      color: 'white',
      level: WEEKDAY_RAMP[0]!.level,
      levelName: aiLevel(WEEKDAY_RAMP[0]!.level).name,
      materialEdge: 'Up a rook for a pawn',
      myAttempt: null,
      unfinished: null,
      streak: 0,
      nextInMs: 12 * HOUR,
    });
    expect(today.rules).toMatchObject({ maxMoves: 60, resignEval: -10, resignTurns: 2 });
  });
});

describe('playing the daily', () => {
  it('wins by checkmate, records the game and allows one attempt per day', async () => {
    const alice = t.signIn('1', 'alice');
    const started = await alice.api.daily.start();
    expect(started).toMatchObject({ number: 7, status: 'playing', moves: [], fen: BACK_RANK, playerMoves: 0 });
    expect(await alice.api.daily.start()).toEqual(started);

    clock += 75_000;
    const won = await alice.api.daily.move({ number: 7, uci: 'a1a8', ply: 0 });
    expect(won).toMatchObject({
      status: 'won',
      ending: 'checkmate',
      reply: null,
      moves: ['a1a8'],
      playerMoves: 1,
      timeMs: 75_000,
      streak: 1,
    });
    expect(won.shareText).toBe('chessdc daily #7 ♟ Won in 1 move · 1:15 🔥1');

    const game = await t.anon.games.get({ id: won.gameId! });
    expect(game).toMatchObject({
      mode: 'standard',
      origin: 'daily',
      white: { kind: 'user', user: alice.user },
      black: { kind: 'ai', level: WEEKDAY_RAMP[0]!.level },
      initialFen: BACK_RANK,
      moves: ['a1a8'],
      moveTimes: [75_000],
      result: '1-0',
      termination: 'checkmate',
    });

    await expect(alice.api.daily.start()).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(alice.api.daily.move({ number: 7, uci: 'g1f1', ply: 1 })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await alice.api.daily.today()).myAttempt).toMatchObject({ status: 'won', gameId: won.gameId });
  });

  it('plays the computer reply and counts only the player thinking time', async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    clock += 5000;
    const first = await alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 });
    expect(first).toMatchObject({ status: 'playing', reply: 'b7b6', moves: ['h2h3', 'b7b6'], playerMoves: 1, timeMs: 5000 });
    clock += 2000;
    const second = await alice.api.daily.move({ number: 7, uci: 'a1a8', ply: 2 });
    expect(second).toMatchObject({ status: 'won', playerMoves: 2, timeMs: 7000 });
  });

  it('rejects stale, illegal and early moves', async () => {
    const alice = t.signIn('1');
    await expect(alice.api.daily.move({ number: 7, uci: 'a1a8', ply: 0 })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    await expect(alice.api.daily.resign({ number: 7 })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    await alice.api.daily.start();
    await expect(alice.api.daily.move({ number: 7, uci: 'a1a8', ply: 2 })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(alice.api.daily.move({ number: 7, uci: 'a1h8', ply: 0 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(alice.api.daily.move({ number: 7, uci: 'zz', ply: 0 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(t.anon.daily.start()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it("serializes one player's moves so a duplicate is rejected as stale", async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    const results = await Promise.allSettled([
      alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 }),
      alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(results[1]).toMatchObject({ reason: { code: 'CONFLICT' } });
  });

  it('keeps the attempt unchanged when the computer fails', async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    engine.respond = () => {
      throw new Error('engine crashed');
    };
    await expect(alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 })).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
    engine.respond = respond;
    expect(await alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 })).toMatchObject({ moves: ['h2h3', 'b7b6'] });
  });

  it('says the computer is busy (and keeps the attempt) when the engine queue is full', async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    engine.respond = () => {
      throw new EngineBusyError();
    };
    await expect(alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      message: 'The computer is busy right now. Try again in a moment.',
    });
    engine.respond = respond;
    expect(await alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 })).toMatchObject({ moves: ['h2h3', 'b7b6'] });
  });
});

describe('computer resignation', () => {
  it('resigns after judging itself lost on two turns in a row', async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    judgeScore = { cp: -1000 };
    const first = await play(alice, 'h2h3');
    expect(first).toMatchObject({ status: 'playing', computerLosingTurns: 1, reply: 'b7b6' });
    const second = await play(alice, 'g2g3');
    expect(second).toMatchObject({ status: 'won', ending: 'computer-resigned', reply: null, playerMoves: 2, computerLosingTurns: 2 });
    expect(await t.anon.games.get({ id: second.gameId! })).toMatchObject({
      result: '1-0',
      termination: 'resign',
      moves: ['h2h3', 'b7b6', 'g2g3'],
    });
  });

  it('counts a forced mate against it, and starts over after a better turn', async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    judgeScore = { mate: -4 };
    await play(alice, 'h2h3');
    judgeScore = { cp: -999 };
    expect(await play(alice, 'g2g3')).toMatchObject({ status: 'playing', computerLosingTurns: 0 });
    judgeScore = { mate: -3 };
    expect(await play(alice, 'f2f3')).toMatchObject({ status: 'playing', computerLosingTurns: 1 });
    expect(await play(alice, 'g1f2')).toMatchObject({ status: 'won', ending: 'computer-resigned' });
  });
});

describe('failing', () => {
  it('fails on a draw', async () => {
    useDaily(STALEMATE_TRAP);
    const alice = t.signIn('1');
    await alice.api.daily.start();
    const drawn = await play(alice, 'b6c7');
    expect(drawn).toMatchObject({ status: 'failed', ending: 'draw', termination: 'stalemate', streak: 0 });
    expect(drawn.shareText).toBe('chessdc daily #7 ❌ Drew in 1 move');
    expect(await t.anon.games.get({ id: drawn.gameId! })).toMatchObject({ result: '1/2-1/2', termination: 'stalemate' });
  });

  it('fails when the computer checkmates', async () => {
    useDaily(BACK_RANK_AGAINST);
    preferred = ['d8d1'];
    const alice = t.signIn('1');
    await alice.api.daily.start();
    const lost = await play(alice, 'a5a6');
    expect(lost).toMatchObject({ status: 'failed', ending: 'checkmated', reply: 'd8d1', moves: ['a5a6', 'd8d1'] });
    expect(lost.shareText).toBe('chessdc daily #7 ❌ Lost in 1 move');
    expect(await t.anon.games.get({ id: lost.gameId! })).toMatchObject({ result: '0-1', termination: 'checkmate' });
  });

  it('fails on resigning', async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    await play(alice, 'h2h3');
    const resigned = await alice.api.daily.resign({ number: 7 });
    expect(resigned).toMatchObject({ status: 'failed', ending: 'resigned', shareText: 'chessdc daily #7 ❌ Resigned after 1 move' });
    expect(await t.anon.games.get({ id: resigned.gameId! })).toMatchObject({ result: '0-1', termination: 'resign' });
  });

  it('fails when the 60th move does not win, but a 60th-move mate still counts', async () => {
    const alice = t.signIn('1');
    const bob = t.signIn('2');
    for (const p of [alice, bob]) {
      await p.api.daily.start();
      // Jump to the last allowed move instead of playing 59 first.
      t.services.db
        .update(dailyAttempts)
        .set({ playerMoves: 59 })
        .where(and(eq(dailyAttempts.userId, p.user.id), eq(dailyAttempts.day, 7)))
        .run();
    }
    const out = await play(alice, 'h2h3');
    expect(out).toMatchObject({ status: 'failed', ending: 'move-limit', reply: null, playerMoves: 60 });
    expect(out.shareText).toBe('chessdc daily #7 ❌ Out of moves (60)');
    expect(await t.anon.games.get({ id: out.gameId! })).toMatchObject({ result: null, termination: 'move-limit' });
    expect(await play(bob, 'a1a8')).toMatchObject({ status: 'won', playerMoves: 60 });
  });
});

describe('across midnight', () => {
  it('lets an attempt finish after midnight and counts it for its own day', async () => {
    const alice = t.signIn('1', 'alice');
    clock = Date.UTC(2026, 11, 7, 23, 59);
    await alice.api.daily.start();
    await play(alice, 'h2h3');

    clock = Date.UTC(2026, 11, 8, 0, 5);
    const today = await alice.api.daily.today();
    expect(today).toMatchObject({ number: 8, myAttempt: null, unfinished: { number: 7, status: 'playing' } });
    await expect(alice.api.daily.start()).rejects.toMatchObject({ code: 'CONFLICT', message: 'Finish daily #7 first' });

    const won = await alice.api.daily.move({ number: 7, uci: 'a1a8', ply: 2 });
    expect(won).toMatchObject({ number: 7, status: 'won', timeMs: 6 * 60_000 });
    expect((await alice.api.daily.leaderboard({ scope: 'global', number: 7 })).entries.map((e) => e.user.name)).toEqual(['alice']);
    expect((await alice.api.daily.leaderboard({ scope: 'global' })).entries).toEqual([]);
    expect(await alice.api.daily.start()).toMatchObject({ number: 8, status: 'playing' });
  });

  it("rejects an old tab's commands once its attempt is over, without touching the newer one", async () => {
    const alice = t.signIn('1', 'alice');
    clock = Date.UTC(2026, 11, 7, 23, 59);
    await alice.api.daily.start();
    await play(alice, 'h2h3');

    // Another tab finishes yesterday's attempt and starts today's.
    clock = Date.UTC(2026, 11, 8, 0, 5);
    await alice.api.daily.move({ number: 7, uci: 'a1a8', ply: 2 });
    await alice.api.daily.start();

    // The old tab still shows #7 at ply 2.
    await expect(alice.api.daily.resign({ number: 7 })).rejects.toMatchObject({ code: 'CONFLICT', message: 'Daily #7 is already over' });
    await expect(alice.api.daily.move({ number: 7, uci: 'h3h4', ply: 2 })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(alice.api.daily.move({ number: 9, uci: 'h2h3', ply: 0 })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    expect((await alice.api.daily.today()).myAttempt).toMatchObject({ number: 8, status: 'playing', moves: [] });
  });
});

describe('leaderboard', () => {
  async function finish(player: TestUser, thinkMs: number, ...moves: string[]): Promise<void> {
    await player.api.daily.start();
    for (const uci of moves) {
      clock += thinkMs;
      await play(player, uci);
    }
  }

  it('ranks wins first, then fewer moves, then less time', async () => {
    const [slow2, fast2, quick1, loser] = ['slow2', 'fast2', 'quick1', 'loser'].map((n, i) => t.signIn(String(i + 1), n)) as [
      TestUser,
      TestUser,
      TestUser,
      TestUser,
    ];
    await finish(slow2, 30_000, 'h2h3', 'a1a8');
    await finish(fast2, 10_000, 'h2h3', 'a1a8');
    await finish(quick1, 100_000, 'a1a8');
    await finish(loser, 1000, 'h2h3');
    await loser.api.daily.resign({ number: 7 });
    const unfinished = t.signIn('9', 'unfinished');
    await unfinished.api.daily.start();

    const board = await loser.api.daily.leaderboard({ scope: 'global' });
    expect(board.entries.map((e) => [e.rank, e.user.name, e.status, e.playerMoves, e.timeMs])).toEqual([
      [1, 'quick1', 'won', 1, 100_000],
      [2, 'fast2', 'won', 2, 20_000],
      [3, 'slow2', 'won', 2, 60_000],
      [4, 'loser', 'failed', 1, 1000],
    ]);
    expect(board.me).toMatchObject({ rank: 4, ending: 'resigned' });
    expect(board).toMatchObject({ number: 7, date: '2026-12-07', scope: 'global' });
  });

  it("returns only the top rows, plus the viewer's own rank below them", async () => {
    useDaily(BACK_RANK, { leaderboardSize: 2 });
    const players = ['fast', 'mid', 'slow'].map((n, i) => t.signIn(String(i + 1), n));
    for (const [i, p] of players.entries()) await finish(p, (i + 1) * 1000, 'a1a8');
    const slow = players[2]!;

    const board = await slow.api.daily.leaderboard({ scope: 'global' });
    expect(board.entries.map((e) => [e.rank, e.user.name])).toEqual([
      [1, 'fast'],
      [2, 'mid'],
    ]);
    expect(board.me).toMatchObject({ rank: 3, user: { name: 'slow' }, timeMs: 3000 });
    expect((await players[0]!.api.daily.leaderboard({ scope: 'global' })).me).toMatchObject({ rank: 1 });
  });

  it("limits the guild board to people seen in the viewer's Discord server", async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const carol = t.signIn('3', 'carol');
    t.discord.addInstance('inst-1', ['1', '2'], { guildId: 'g1' });
    t.discord.addInstance('inst-2', ['3'], { guildId: 'g2' });
    for (const [p, instanceId] of [
      [alice, 'inst-1'],
      [bob, 'inst-1'],
      [carol, 'inst-2'],
    ] as const) {
      const room = await t.services.rooms.resolve(p.user, { kind: 'discord', instanceId });
      t.services.rooms.enter(room, p.user);
    }
    for (const p of [alice, bob, carol]) await finish(p, 1000, 'a1a8');

    const board = await alice.api.daily.leaderboard({ scope: 'guild' });
    expect(board.entries.map((e) => e.user.name).sort()).toEqual(['alice', 'bob']);
    expect((await carol.api.daily.leaderboard({ scope: 'guild' })).entries.map((e) => e.user.name)).toEqual(['carol']);

    const dave = t.signIn('4', 'dave');
    await expect(dave.api.daily.leaderboard({ scope: 'guild' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  });
});

describe('streaks', () => {
  it('counts days won in a row, keeps it alive until today is played and resets on a fail', async () => {
    const alice = t.signIn('1');
    for (let day = 0; day < 3; day++) {
      clock = MONDAY_NOON + day * 24 * HOUR;
      await alice.api.daily.start();
      await play(alice, 'a1a8');
    }
    expect((await alice.api.daily.today()).streak).toBe(3);

    clock += 24 * HOUR;
    expect((await alice.api.daily.today()).streak).toBe(3);
    await alice.api.daily.start();
    expect((await alice.api.daily.today()).streak).toBe(3);
    const failed = await alice.api.daily.resign({ number: 10 });
    expect(failed.shareText).toBe('chessdc daily #10 ❌ Resigned after 0 moves');
    expect((await alice.api.daily.today()).streak).toBe(0);

    clock += 2 * 24 * HOUR;
    await alice.api.daily.start();
    expect(await play(alice, 'a1a8')).toMatchObject({ streak: 1, shareText: expect.stringContaining('🔥1') });
  });
});
