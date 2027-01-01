import { type EngineScore, replayMoves, type SearchRequest, type SearchResult } from '@rok/rules';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { EngineBusyError } from '../../engine/engine';
import { FakeEngine, firstLegalMove } from '../../engine/testing';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { EVAL_BUCKETS, WEEKDAY_RAMP } from './schedule';
import { dailyAttempts } from './schema';
import { DailyService, RECAP_RENDER_MS } from './service';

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
/** What the move check says about every position, for the side to move: with one score for all, every move is perfect. */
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
  // The move check runs without a time limit; level searches always have one.
  if (req.movetime === undefined) return { bestmove: null, lines: [{ depth: 12, multipv: 1, score: judgeScore, pv: [], nodes: null }] };
  const pick = preferred.find((m) => isLegal(req, m)) ?? firstLegalMove(req).bestmove;
  return { bestmove: pick, lines: pick ? [{ depth: 1, multipv: 1, score: { cp: 0 }, pv: [pick], nodes: null }] : [] };
}

/** Serves `fen` on every day of the week. */
function useDaily(fen: string, options: { leaderboardSize?: number; qualityRetryMs?: number } = {}): void {
  const positions = EVAL_BUCKETS.map((b) => ({ id: `p${b.bucket}`, fen, color: 'white' as const, eval: b.minCp, bucket: b.bucket }));
  t.services.daily = new DailyService({
    ...t.services,
    engine,
    secret: 'test-secret',
    now: () => clock,
    positions,
    ...options,
  });
}

/** Plays moves in the player's attempt in progress (today's, or an unfinished earlier one); a finished one gets its stars. */
async function play(player: TestUser, ...moves: string[]) {
  const today = await player.api.daily.today();
  const attempt = today.myAttempt?.status === 'playing' ? today.myAttempt : today.unfinished;
  if (!attempt) throw new Error('No attempt in progress');
  let result = await player.api.daily.move({ number: attempt.number, uci: moves[0]!, ply: attempt.moves.length });
  for (const uci of moves.slice(1)) result = await player.api.daily.move({ number: attempt.number, uci, ply: result.moves.length });
  if (result.status !== 'playing') await t.services.daily.quality.idle();
  return result;
}

beforeEach(async () => {
  t = await createTestContext();
  clock = MONDAY_NOON;
  engine = new FakeEngine(respond);
  judgeScore = { cp: -680 };
  preferred = ['b7b6', 'b6b5', 'b5b4', 'b4b3'];
  useDaily(BACK_RANK);
});

afterEach(async () => {
  // Let background move-quality checks and channel cards finish before the database closes.
  await t.services.daily.cards.idle();
  await t.services.daily.quality.idle();
  t.close();
});

describe('daily.today', () => {
  it('shows the challenge to signed-out visitors', async () => {
    const today = await t.anon.daily.today();
    expect(today).toMatchObject({
      number: 7,
      date: '2026-12-07',
      fen: BACK_RANK,
      color: 'white',
      level: WEEKDAY_RAMP[0]!.level,
      myAttempt: null,
      unfinished: null,
      streak: 0,
      nextInMs: 12 * HOUR,
    });
    expect(today.practice).toBeNull();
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
    // Stars need the server's look at the moves, which comes after.
    expect(won).toMatchObject({ stars: null, accuracy: null, botHealth: null, quality: null });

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

describe('the computer', () => {
  it('plays on however lost it is, and nothing says how you are doing', async () => {
    const alice = t.signIn('1');
    judgeScore = { mate: -4 };
    await alice.api.daily.start();
    const after = await play(alice, 'h2h3', 'g2g3', 'f2f3', 'g1f2');
    expect(after).toMatchObject({ status: 'playing', playerMoves: 4, reply: 'b4b3', stars: null, accuracy: null, botHealth: null });
    // No search but the computer's own moves, so there is nothing to give away.
    expect(engine.requests.filter((r) => r.movetime === undefined)).toEqual([]);
  });
});

describe('failing', () => {
  it('fails on a draw', async () => {
    useDaily(STALEMATE_TRAP);
    const alice = t.signIn('1');
    await alice.api.daily.start();
    const drawn = await play(alice, 'b6c7');
    expect(drawn).toMatchObject({ status: 'failed', ending: 'draw', termination: 'stalemate', streak: 1 });
    expect(await t.anon.games.get({ id: drawn.gameId! })).toMatchObject({ result: '1/2-1/2', termination: 'stalemate' });
  });

  it('fails when the computer checkmates', async () => {
    useDaily(BACK_RANK_AGAINST);
    preferred = ['d8d1'];
    const alice = t.signIn('1');
    await alice.api.daily.start();
    const lost = await play(alice, 'a5a6');
    expect(lost).toMatchObject({ status: 'failed', ending: 'checkmated', reply: 'd8d1', moves: ['a5a6', 'd8d1'] });
    expect(await t.anon.games.get({ id: lost.gameId! })).toMatchObject({ result: '0-1', termination: 'checkmate' });
  });

  it('fails on resigning', async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    await play(alice, 'h2h3');
    const resigned = await alice.api.daily.resign({ number: 7 });
    expect(resigned).toMatchObject({ status: 'failed', ending: 'resigned', playerMoves: 1 });
    expect(await t.anon.games.get({ id: resigned.gameId! })).toMatchObject({ result: '0-1', termination: 'resign' });
  });

  it('fails when the 100th move does not win, but a 100th-move mate still counts', async () => {
    const alice = t.signIn('1');
    const bob = t.signIn('2');
    for (const p of [alice, bob]) {
      await p.api.daily.start();
      // Jump to the last allowed move instead of playing 99 first.
      t.services.db
        .update(dailyAttempts)
        .set({ playerMoves: 99 })
        .where(and(eq(dailyAttempts.userId, p.user.id), eq(dailyAttempts.day, 7)))
        .run();
    }
    const out = await play(alice, 'h2h3');
    expect(out).toMatchObject({ status: 'failed', ending: 'move-limit', reply: null, playerMoves: 100, stars: 0 });
    expect(await t.anon.games.get({ id: out.gameId! })).toMatchObject({ result: null, termination: 'move-limit' });
    expect(await play(bob, 'a1a8')).toMatchObject({ status: 'won', playerMoves: 100 });
  });
});

/** Move check verdicts by ply: h2h3 throws the win away, b7b6 gives it back. */
function scriptQuality(): void {
  const verdicts: SearchResult[] = [
    { bestmove: 'a1a8', lines: [{ depth: 12, multipv: 1, score: { mate: 1 }, pv: ['a1a8'], nodes: null }] },
    { bestmove: 'g8f8', lines: [{ depth: 12, multipv: 1, score: { cp: 300 }, pv: ['g8f8'], nodes: null }] },
    { bestmove: 'a1a8', lines: [{ depth: 12, multipv: 1, score: { mate: 1 }, pv: ['a1a8'], nodes: null }] },
  ];
  engine.respond = (req) => (req.depth === 12 ? verdicts[req.moves?.length ?? 0]! : respond(req));
}

describe('stars', () => {
  it("come from the moves' accuracy, with the bot's health along the way, and reach the stored game", async () => {
    scriptQuality();
    const alice = t.signIn('1', 'alice');
    await alice.api.daily.start();
    const won = await play(alice, 'h2h3', 'a1a8');
    expect((await alice.api.daily.today()).myAttempt).toMatchObject({ stars: 1, accuracy: 50, botHealth: [0, 75, 0] });
    expect(await alice.api.daily.run({ number: 7 })).toMatchObject({ practice: false, stars: 1, accuracy: 50 });
    expect((await t.anon.games.get({ id: won.gameId! })).meta).toEqual({ quest: { stars: 1 } });
  });

  it('rank an accurate win above a shorter, sloppier one', async () => {
    const sloppy = t.signIn('1', 'sloppy');
    const accurate = t.signIn('2', 'accurate');
    scriptQuality();
    await sloppy.api.daily.start();
    await play(sloppy, 'h2h3', 'a1a8');
    engine.respond = respond;
    await accurate.api.daily.start();
    await play(accurate, 'h2h3', 'g2g3', 'a1a8');

    const board = await accurate.api.daily.leaderboard({ scope: 'global' });
    expect(board.entries.map((e) => [e.rank, e.user.name, e.result?.stars])).toEqual([
      [1, 'accurate', 3],
      [2, 'sloppy', 1],
    ]);
    expect((await sloppy.api.daily.leaderboard({ scope: 'global' })).me).toMatchObject({ rank: 2 });
    const stars = await accurate.api.daily.starBoard({ scope: 'global', period: 'week' });
    expect(stars.entries.map((e) => [e.user.name, e.stars])).toEqual([
      ['accurate', 3],
      ['sloppy', 1],
    ]);
  });

  it('stay as they were for a quest from before accuracy counted, even when its moves are checked late', async () => {
    scriptQuality();
    const alice = t.signIn('1', 'alice');
    await alice.api.daily.start();
    await play(alice, 'h2h3', 'a1a8');
    t.services.db.update(dailyAttempts).set({ stars: 3, accuracy: null, quality: null, botHealth: null }).run();
    useDaily(BACK_RANK);
    await t.services.daily.quality.idle();
    expect((await alice.api.daily.today()).myAttempt).toMatchObject({ stars: 3, quality: ['blunder', 'best'] });
  });
});

describe('practice', () => {
  const PRACTICE = { number: 7, practice: true } as const;

  it('opens only once the run that counts is over', async () => {
    const alice = t.signIn('1');
    await expect(alice.api.daily.practice({ number: 7 })).rejects.toMatchObject({ code: 'CONFLICT' });
    await alice.api.daily.start();
    await expect(alice.api.daily.practice({ number: 7 })).rejects.toMatchObject({ code: 'CONFLICT' });
    await alice.api.daily.resign({ number: 7 });
    expect(await alice.api.daily.practice({ number: 7 })).toMatchObject({ practice: true, status: 'playing', fen: BACK_RANK, moves: [] });
  });

  it('after a loss, wins again and again without touching the result, streak, boards or events', async () => {
    const alice = t.signIn('1', 'alice');
    const ended = vi.fn();
    t.services.events.on('daily.ended', ended);
    await giveUp(alice);
    const board = await alice.api.daily.leaderboard({ scope: 'global' });
    const history = await alice.api.daily.history({ days: 1 });
    expect(ended).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 2; i++) {
      await alice.api.daily.practice({ number: 7 });
      const won = await alice.api.daily.move({ ...PRACTICE, uci: 'a1a8', ply: 0 });
      expect(won).toMatchObject({ practice: true, status: 'won', streak: 1 });
      await t.services.daily.quality.idle();
      expect(await alice.api.daily.run(PRACTICE)).toMatchObject({ status: 'won', stars: 3, accuracy: 100 });
      expect((await t.anon.games.get({ id: won.gameId! })).meta).toEqual({ quest: { stars: 3, practice: true } });
    }
    expect((await alice.api.daily.today()).myAttempt).toMatchObject({ status: 'failed', ending: 'resigned' });
    expect(await alice.api.daily.leaderboard({ scope: 'global' })).toEqual(board);
    expect(await alice.api.daily.history({ days: 1 })).toEqual(history);
    expect(t.services.daily.questRecord('1')).toEqual({ finished: 1, wins: 0, bestStreak: 1 });
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('goes on where it was left, also after a restart, and gives up like any run', async () => {
    const alice = t.signIn('1');
    await win(alice);
    await alice.api.daily.practice({ number: 7 });
    await alice.api.daily.move({ ...PRACTICE, uci: 'h2h3', ply: 0 });
    useDaily(BACK_RANK);
    const again = await alice.api.daily.practice({ number: 7 });
    expect(again).toMatchObject({ status: 'playing', moves: ['h2h3', 'b7b6'] });
    expect((await alice.api.daily.today()).practice).toEqual(again);
    await expect(alice.api.daily.move({ ...PRACTICE, uci: 'a1a8', ply: 0 })).rejects.toMatchObject({ code: 'CONFLICT' });

    expect(await alice.api.daily.resign(PRACTICE)).toMatchObject({ practice: true, status: 'failed', stars: 0 });
    const today = await alice.api.daily.today();
    expect(today).toMatchObject({ practice: null, myAttempt: { status: 'won', stars: 3 }, streak: 1 });
    await expect(alice.api.daily.resign(PRACTICE)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('plays a past quest never started on its day, without filling that day in', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    // The level everyone faced on #7 stays, whatever the ramp says now.
    await bob.api.daily.start();
    t.services.db.update(dailyAttempts).set({ level: 6 }).run();
    clock += 2 * DAY; // #9
    expect(await alice.api.daily.quest({ number: 7 })).toMatchObject({
      number: 7,
      date: '2026-12-07',
      fen: BACK_RANK,
      level: 6,
      first: null,
      practice: null,
    });
    await alice.api.daily.practice({ number: 7 });
    expect(await alice.api.daily.move({ ...PRACTICE, uci: 'a1a8', ply: 0 })).toMatchObject({
      practice: true,
      status: 'won',
      level: 6,
      streak: 0,
    });
    await t.services.daily.quality.idle();
    expect(await alice.api.daily.quest({ number: 7 })).toMatchObject({ first: null, practice: { status: 'won', stars: 3 } });
    expect((await alice.api.daily.history({ days: 3 })).days.map((d) => d.state)).toEqual(['today', 'missed', 'missed']);
    expect((await alice.api.daily.leaderboard({ scope: 'global', number: 7 })).entries).toEqual([]);
    expect(await alice.api.daily.start()).toMatchObject({ number: 9, practice: false });
  });

  it('sends you back to a past run that still counts, and knows no future quests', async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    clock += DAY;
    await expect(alice.api.daily.practice({ number: 7 })).rejects.toMatchObject({ code: 'CONFLICT', message: 'Finish quest #7 first' });
    expect(await alice.api.daily.quest({ number: 7 })).toMatchObject({ first: { status: 'playing' } });
    await expect(alice.api.daily.quest({ number: 9 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(alice.api.daily.practice({ number: 9 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it("never holds up the next day's quest", async () => {
    const alice = t.signIn('1');
    await win(alice);
    await alice.api.daily.practice({ number: 7 });
    clock += DAY;
    expect(await alice.api.daily.today()).toMatchObject({ number: 8, unfinished: null, practice: null });
    expect(await alice.api.daily.start()).toMatchObject({ number: 8, practice: false });
  });
});

describe('computer level', () => {
  it("keeps a day's level for everyone once someone started it", async () => {
    const alice = t.signIn('1');
    await alice.api.daily.start();
    // As if alice started before the weekly ramp changed.
    t.services.db.update(dailyAttempts).set({ level: 6 }).run();
    expect(await t.anon.daily.today()).toMatchObject({ level: 6 });
    expect(await t.signIn('2').api.daily.start()).toMatchObject({ level: 6 });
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
    // It doesn't hold up today's quest, and both can go on side by side.
    expect(await alice.api.daily.start()).toMatchObject({ number: 8, status: 'playing' });
    expect(await alice.api.daily.today()).toMatchObject({ myAttempt: { number: 8 }, unfinished: { number: 7 } });

    const won = await alice.api.daily.move({ number: 7, uci: 'a1a8', ply: 2 });
    expect(won).toMatchObject({ number: 7, status: 'won', timeMs: 6 * 60_000 });
    expect((await alice.api.daily.leaderboard({ scope: 'global', number: 7 })).entries.map((e) => e.user.name)).toEqual(['alice']);
    expect((await alice.api.daily.leaderboard({ scope: 'global' })).entries).toEqual([]);
    expect((await alice.api.daily.today()).myAttempt).toMatchObject({ number: 8, status: 'playing', moves: [] });
  });

  it('counts an old run finished late for its own day, which mends the streak', async () => {
    const alice = t.signIn('1', 'alice');
    await win(alice); // #7
    clock += DAY;
    await alice.api.daily.start(); // #8, left open
    clock += DAY;
    await win(alice); // #9
    expect((await alice.api.daily.today()).streak).toBe(1);
    expect(await alice.api.daily.resign({ number: 8 })).toMatchObject({ number: 8, practice: false, status: 'failed' });
    expect((await alice.api.daily.today()).streak).toBe(3);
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
    await expect(alice.api.daily.resign({ number: 7 })).rejects.toMatchObject({ code: 'CONFLICT', message: 'Quest #7 is already over' });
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
    expect(board.entries.map((e) => [e.rank, e.user.name, e.status, e.result?.playerMoves, e.result?.timeMs])).toEqual([
      [1, 'quick1', 'won', 1, 100_000],
      [2, 'fast2', 'won', 2, 20_000],
      [3, 'slow2', 'won', 2, 60_000],
      [4, 'loser', 'failed', 1, 1000],
    ]);
    expect(board.me).toMatchObject({ rank: 4, result: { ending: 'resigned', stars: 0 } });
    expect(board.entries[0]?.result?.stars).toBe(3);
    expect(board.playing.map((u) => u.name)).toEqual(['unfinished']);
    expect(board).toMatchObject({ number: 7, date: '2026-12-07', scope: 'global' });

    // Hidden in Settings: off both boards for everyone else, and your own row stays for you.
    await quick1.api.hub.setPrefs({ hideFromBoard: true });
    clock += 60_000;
    const names = (b: { entries: { user: { name: string } }[] }) => b.entries.map((e) => e.user.name);
    const stars = (who: TestUser) => who.api.daily.starBoard({ scope: 'global', period: 'week' });
    expect(names(await loser.api.daily.leaderboard({ scope: 'global' }))).toEqual(['fast2', 'slow2', 'loser']);
    expect(names(await stars(loser))).not.toContain('quick1');
    expect((await quick1.api.daily.leaderboard({ scope: 'global' })).me).toMatchObject({ rank: 1, user: { name: 'quick1' } });
    expect((await stars(quick1)).me).toMatchObject({ user: { name: 'quick1' } });
    // Nor in the picture anyone can share.
    const recap = t.services.daily.boards.recapData(7, null);
    expect(recap.rows.map((r) => r.name)).toEqual(['fast2', 'slow2', 'loser', 'unfinished']);
    expect(recap).toMatchObject({ more: 0, rows: [{ rank: 1 }, { rank: 2 }, { rank: 3 }, { rank: null }] });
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
    expect(board.me).toMatchObject({ rank: 3, user: { name: 'slow' }, result: { timeMs: 3000 } });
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
  it('counts days played in a row, win or lose, and keeps it alive until today is over', async () => {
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
    expect(failed).toMatchObject({ ending: 'resigned', playerMoves: 0 });
    expect(await alice.api.daily.today()).toMatchObject({ streak: 4, freeze: { ready: false, daysToGo: 3 } });

    // A missed day ends it.
    clock += 2 * 24 * HOUR;
    expect((await alice.api.daily.today()).streak).toBe(0);
    await alice.api.daily.start();
    expect(await play(alice, 'a1a8')).toMatchObject({ status: 'won', streak: 1 });
  });
});

const DAY = 24 * HOUR;

/** Starts today's attempt and mates at once (a 3-star win). */
async function win(player: TestUser) {
  await player.api.daily.start();
  return play(player, 'a1a8');
}

/** Starts today's attempt and gives up (a miss). */
async function giveUp(player: TestUser) {
  const { number } = await player.api.daily.start();
  return player.api.daily.resign({ number });
}

/** Puts players in one Discord server's room, so the daily notes them as its members. */
async function inGuild(guildId: string, instanceId: string, ...players: TestUser[]) {
  t.discord.addInstance(
    instanceId,
    players.map((p) => p.user.id),
    { guildId, channelId: `chan-${guildId}` },
  );
  for (const p of players) {
    const room = await t.services.rooms.resolve(p.user, { kind: 'discord', instanceId });
    t.services.rooms.enter(room, p.user);
    await p.api.daily.today();
  }
}

describe('hidden results', () => {
  it('shows names and status only until you finish, then the full board', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const carol = t.signIn('3', 'carol');
    await win(alice);
    await bob.api.daily.start();

    for (const viewer of [bob, carol]) {
      const hidden = await viewer.api.daily.leaderboard({ scope: 'global' });
      expect(hidden).toMatchObject({ revealed: false, me: null });
      expect(hidden.entries).toEqual([{ rank: null, user: alice.user, status: 'won', result: null }]);
      expect(hidden.playing.map((u) => u.name)).toEqual(['bob']);
    }
    await expect(bob.api.daily.recapUrl({ number: 7, scope: 'global' })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await play(bob, 'h2h3', 'a1a8');
    const shown = await bob.api.daily.leaderboard({ scope: 'global' });
    expect(shown.revealed).toBe(true);
    expect(shown.entries.map((e) => [e.rank, e.user.name, e.result?.playerMoves, e.result?.stars])).toEqual([
      [1, 'alice', 1, 3],
      [2, 'bob', 2, 3],
    ]);
    expect(shown.entries[0]?.result?.gameId).toBeTruthy();

    // Carol never played #7; once it is over she can't anymore, so she may look.
    clock += DAY;
    expect((await carol.api.daily.leaderboard({ scope: 'global', number: 7 })).revealed).toBe(true);
    expect((await carol.api.daily.leaderboard({ scope: 'global' })).revealed).toBe(false);
  });

  it('keeps a past day hidden while your attempt at it is still running', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    await win(alice);
    await bob.api.daily.start();
    clock += DAY;
    expect((await bob.api.daily.leaderboard({ scope: 'global', number: 7 })).revealed).toBe(false);
  });
});

describe('move quality', () => {
  it('tags each player move in the background once the attempt ends', async () => {
    scriptQuality();
    const alice = t.signIn('1', 'alice');
    await alice.api.daily.start();
    const playing = await play(alice, 'h2h3');
    expect(playing.quality).toBeNull();
    const won = await play(alice, 'a1a8');
    expect(won.quality).toBeNull();

    await t.services.daily.quality.idle();
    expect((await alice.api.daily.today()).myAttempt?.quality).toEqual(['blunder', 'best']);
    expect((await alice.api.daily.leaderboard({ scope: 'global' })).me?.result?.quality).toEqual(['blunder', 'best']);
    // The final, mated position is scored without the engine.
    expect(engine.requests.filter((r) => r.depth === 12).map((r) => r.moves?.length)).toEqual([0, 1, 2]);
  });

  it('tags attempts that finished before a restart', async () => {
    scriptQuality();
    const alice = t.signIn('1', 'alice');
    await alice.api.daily.start();
    await play(alice, 'h2h3', 'a1a8');
    await t.services.daily.quality.idle();
    // As if the server stopped before the check ran.
    t.services.db.update(dailyAttempts).set({ quality: null }).run();

    useDaily(BACK_RANK);
    await t.services.daily.quality.idle();
    expect((await alice.api.daily.today()).myAttempt?.quality).toEqual(['blunder', 'best']);
  });

  it('waits and retries when the engine is busy', async () => {
    useDaily(BACK_RANK, { qualityRetryMs: 1 });
    scriptQuality();
    const scripted = engine.respond;
    let busyAnswers = 2;
    engine.respond = (req) => {
      if (req.depth === 12 && busyAnswers-- > 0) throw new EngineBusyError();
      return scripted(req);
    };
    const alice = t.signIn('1', 'alice');
    await win(alice);
    await t.services.daily.quality.idle();
    expect(busyAnswers).toBeLessThan(0);
    expect((await alice.api.daily.today()).myAttempt?.quality).toEqual(['best']);
  });
});

describe('server streak', () => {
  it('counts days in a row someone in the server played, ignoring other servers', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const carol = t.signIn('3', 'carol');
    await inGuild('g1', 'inst-1', alice, bob);
    await inGuild('g2', 'inst-2', carol);
    const streak = async () => (await alice.api.daily.leaderboard({ scope: 'guild' })).serverStreak;
    expect(await streak()).toEqual({ days: 0, since: null, playedToday: false });

    await win(alice); // #7
    clock += DAY;
    await giveUp(alice); // #8: nobody wins, but alice played
    clock += DAY;
    await win(carol); // #9: only the other server so far
    expect(await streak()).toEqual({ days: 2, since: '2026-12-07', playedToday: false });
    await win(bob);
    expect(await streak()).toEqual({ days: 3, since: '2026-12-07', playedToday: true });
    expect((await carol.api.daily.leaderboard({ scope: 'guild' })).serverStreak).toEqual({
      days: 1,
      since: '2026-12-09',
      playedToday: true,
    });
    expect((await alice.api.daily.leaderboard({ scope: 'global' })).serverStreak).toBeNull();

    clock += 2 * DAY; // nobody played #10
    expect(await streak()).toEqual({ days: 0, since: null, playedToday: false });
  });
});

describe('star board', () => {
  it('sums stars per player for Monday to Sunday, counting today once you finished it', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const carol = t.signIn('3', 'carol');
    clock = MONDAY_NOON - DAY; // Sunday #6, last week
    await win(carol);
    clock = MONDAY_NOON; // #7
    await win(alice);
    await giveUp(bob);
    clock += DAY; // #8
    await win(alice);
    await win(bob);
    clock += DAY; // #9, today
    await win(bob);

    const rows = async (period: 'week' | 'all', weeksAgo?: number) => {
      const board = await alice.api.daily.starBoard({ scope: 'global', period, weeksAgo });
      return board.entries.map((e) => [e.rank, e.user.name, e.stars, e.cleared, e.played, e.streak]);
    };
    const week = await alice.api.daily.starBoard({ scope: 'global', period: 'week' });
    expect(week).toMatchObject({ from: '2026-12-07', to: '2026-12-13', serverStreak: null, me: { rank: 1, stars: 6 } });
    // Bob's win today stays hidden from Alice until she finishes today.
    expect(await rows('week')).toEqual([
      [1, 'alice', 6, 2, 2, 2],
      [2, 'bob', 3, 1, 2, 3],
    ]);
    await win(alice);
    expect(await rows('week')).toEqual([
      [1, 'alice', 9, 3, 3, 3],
      [2, 'bob', 6, 2, 3, 3],
    ]);
    expect(await rows('week', 1)).toEqual([[1, 'carol', 3, 1, 1, 0]]);
    expect((await rows('all')).map((r) => r[1])).toEqual(['alice', 'bob', 'carol']);
  });

  it('limits the guild board to the server and adds its streak', async () => {
    const alice = t.signIn('1', 'alice');
    const carol = t.signIn('3', 'carol');
    await inGuild('g1', 'inst-1', alice);
    await inGuild('g2', 'inst-2', carol);
    await win(alice);
    await win(carol);
    const board = await alice.api.daily.starBoard({ scope: 'guild', period: 'week' });
    expect(board.entries.map((e) => e.user.name)).toEqual(['alice']);
    expect(board.serverStreak).toEqual({ days: 1, since: '2026-12-07', playedToday: true });
  });
});

describe('history', () => {
  it('lists your days with stars, missed days included, and lifetime stats', async () => {
    const alice = t.signIn('1', 'alice');
    await win(alice); // #7
    clock += 2 * DAY; // #8 missed
    await giveUp(alice); // #9
    clock += DAY; // #10, not started
    const history = await alice.api.daily.history({ days: 4 });
    expect(history.days.map((d) => [d.number, d.state, d.stars])).toEqual([
      [10, 'today', null],
      [9, 'failed', 0],
      [8, 'missed', null],
      [7, 'won', 3],
    ]);
    expect(history.stats).toEqual({ quests: 2, stars: 3, streak: 1, bestStreak: 1, freeze: { ready: false, daysToGo: 5 } });
  });

  it('marks a missed day a streak freeze covered', async () => {
    const alice = t.signIn('1', 'alice');
    for (let i = 0; i < 7; i++) {
      await giveUp(alice); // #7 to #13
      clock += DAY;
    }
    expect(await alice.api.daily.today()).toMatchObject({ streak: 7, freeze: { ready: true, daysToGo: 0 } });
    clock += DAY; // #14 missed
    expect((await alice.api.daily.history({ days: 3 })).days.map((d) => d.state)).toEqual(['today', 'frozen', 'failed']);
    expect(await alice.api.daily.today()).toMatchObject({ streak: 7, freeze: { ready: false, daysToGo: 7 } });
  });
});

describe('recap', () => {
  const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  it('serves the image only for a valid signature', async () => {
    const app = await buildApp(t.services);
    try {
      const alice = t.signIn('1', 'alice');
      await win(alice);
      const { url } = await alice.api.daily.recapUrl({ number: 7, scope: 'global' });
      expect(url).toMatch(/^\/api\/daily\/7\/recap\.png\?lang=en&g=global&sig=/);
      const ok = await app.inject({ url });
      expect(ok.statusCode).toBe(200);
      expect(ok.headers['content-type']).toBe('image/png');
      expect([...ok.rawPayload.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
      expect(ok.rawPayload.readUInt32BE(16)).toBe(800);
      expect(ok.rawPayload.readUInt32BE(20)).toBe(418);
      // The language only changes the words: a Turkish picture of the same signed recap.
      const turkish = await app.inject({ url: url.replace('lang=en', 'lang=tr') });
      expect(turkish.statusCode).toBe(200);
      expect(turkish.rawPayload.equals(ok.rawPayload)).toBe(false);

      // The signature covers the day and the scope; anything else is a 404.
      expect((await app.inject({ url: url.replace('/7/', '/6/') })).statusCode).toBe(404);
      expect((await app.inject({ url: url.replace('g=global', 'g=g1') })).statusCode).toBe(404);
      expect((await app.inject({ url: `${url.slice(0, -2)}xx` })).statusCode).toBe(404);
      expect((await app.inject({ url: '/api/daily/7/recap.png?g=global' })).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('draws a signed recap at most once a minute, however often the URL is hit', async () => {
    const alice = t.signIn('1', 'alice');
    await win(alice);
    const { url } = await alice.api.daily.recapUrl({ number: 7, scope: 'global' });
    const sig = new URL(url, 'http://x').searchParams.get('sig')!;
    const first = await t.services.daily.recapImage(7, 'global', sig, 'en');
    expect(await t.services.daily.recapImage(7, 'global', sig, 'en')).toBe(first);
    // Another language is another picture.
    expect(await t.services.daily.recapImage(7, 'global', sig, 'tr')).not.toBe(first);
    clock += RECAP_RENDER_MS;
    const later = await t.services.daily.recapImage(7, 'global', sig, 'en');
    expect(later).not.toBe(first);
    expect(later?.equals(first!)).toBe(true);
  });

  it("signs only days the caller may see, and only for the caller's server", async () => {
    const alice = t.signIn('1', 'alice');
    await expect(alice.api.daily.recapUrl({ number: 7, scope: 'global' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(alice.api.daily.recapUrl({ number: 8, scope: 'global' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(alice.api.daily.recapUrl({ number: 7, scope: 'guild' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    await inGuild('g1', 'inst-1', alice);
    await win(alice);
    expect((await alice.api.daily.recapUrl({ number: 7, scope: 'guild' })).url).toContain('g=g1');
  });

  it("uploads the recap for Discord's share dialog with the player's token, once revealed", async () => {
    const alice = t.signIn('1', 'alice');
    await inGuild('g1', 'inst-1', alice);
    const input = { number: 7, scope: 'guild', accessToken: 'alice-token' } as const;
    await expect(alice.api.daily.recapMoment(input)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await win(alice);

    await t.services.daily.cards.idle();
    const url = 'https://cdn.discordapp.com/attachments/1/2/rok-quest-7.png';
    const spy = vi.spyOn(t.discord, 'request').mockResolvedValue({ attachment: { url } });
    expect(await alice.api.daily.recapMoment(input)).toEqual({ mediaUrl: url });
    const [path, init, auth] = spy.mock.calls[0] as unknown as [string, RequestInit, unknown];
    expect(path).toBe('/applications/100/attachment');
    expect(auth).toEqual({ bearer: 'alice-token' });
    expect(((init.body as FormData).get('file') as File).name).toBe('rok-quest-7.png');
    await expect(alice.api.daily.recapMoment(input)).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });

    clock += 10_000;
    spy.mockResolvedValue(null);
    await expect(alice.api.daily.recapMoment(input)).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
  });
});
