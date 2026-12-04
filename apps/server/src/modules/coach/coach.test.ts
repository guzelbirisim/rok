import { type PositionEval, type SearchResult, START_FEN } from '@rok/rules';
import type { WeakSpotView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../../db/testing';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { LearnService } from '../learn/service';
import { puzzleLine } from './analysis';
import { composePlan, shownPracticeStreak, streakAfterFinish, weekOf } from './plan';
import { endgameKind, type ReviewMotifs, type ReviewPhases, reviewGame } from './review';
import { type StoredReview, shortOpening, tacticSpot, weakSpots } from './weakSpots';

const cp = (value: number, best: string | null): PositionEval => ({ eval: { type: 'cp', value }, best });

// White to move: Nc7+ forks the king and the rook.
const FORK = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';

const base = (over: Partial<Parameters<typeof reviewGame>[0]>) =>
  reviewGame({
    initialFen: FORK,
    moves: ['e1d2', 'e8d7'],
    evals: [cp(500, 'd5c7'), cp(0, 'e8d7'), cp(0, null)],
    color: 'white',
    moveTimes: null,
    timeControl: null,
    result: '1/2-1/2',
    termination: 'agreement',
    botLevel: null,
    opening: null,
    ...over,
  });

describe('reviewGame', () => {
  it('counts a missed fork and the endgame it happened in', () => {
    const r = base({});
    expect(r.motifs.fork).toEqual({ found: 0, missed: 1, allowed: 0 });
    expect(r.missed).toEqual([{ index: 0, motif: 'fork', drop: expect.any(Number) }]);
    expect(r.missed[0]!.drop).toBeGreaterThan(30);
    expect(r.phases.endgame.moves).toBe(1);
    expect(r.phases.endgame.loss.mixed).toBeGreaterThan(30);
    expect(r.phases.clock).toEqual({ timed: false, flagged: false, fastErrors: 0 });
  });

  it('counts a found fork', () => {
    const r = base({ moves: ['d5c7', 'e8d7'], evals: [cp(500, 'd5c7'), cp(500, 'e8d7'), cp(500, null)] });
    expect(r.motifs.fork).toEqual({ found: 1, missed: 0, allowed: 0 });
  });

  it('counts a fork the player allowed with a blunder', () => {
    // Black steps into Nc7+, which forks the king on e8 and the rook on a8.
    const r = reviewGame({
      initialFen: 'r4k2/8/8/1N6/8/8/8/4K3 b - - 0 1',
      moves: ['f8e8', 'b5c7'],
      evals: [cp(-100, 'f8g7'), cp(500, 'b5c7'), cp(500, null)],
      color: 'black',
      moveTimes: null,
      timeControl: null,
      result: null,
      termination: 'unknown',
      botLevel: null,
      opening: null,
    });
    expect(r.motifs.fork).toEqual({ found: 0, missed: 0, allowed: 1 });
  });

  it('counts quick mistakes with time left and losses on time', () => {
    const r = base({
      moveTimes: [1000, 2000],
      timeControl: { initialMs: 300_000, incrementMs: 0 },
      result: '0-1',
      termination: 'timeout',
    });
    expect(r.phases.clock).toEqual({ timed: true, flagged: true, fastErrors: 1 });
  });

  it('remembers the bot the player beat', () => {
    expect(base({ result: '1-0', termination: 'checkmate', botLevel: 3 }).phases.botBeaten).toBe(3);
    expect(base({ result: '0-1', termination: 'checkmate', botLevel: 3 }).phases.botBeaten).toBeNull();
  });
});

describe('endgameKind', () => {
  it('names the material', () => {
    expect(endgameKind(START_FEN)).toBeNull();
    expect(endgameKind('4k3/4p3/8/8/8/8/4P3/4K3 w - - 0 1')).toBe('pawn');
    expect(endgameKind('r3k3/4p3/8/8/8/8/4P3/R3K3 w - - 0 1')).toBe('rook');
    expect(endgameKind('4k3/2n5/8/8/8/8/5B2/4K3 w - - 0 1')).toBe('minor');
    expect(endgameKind('4k3/8/8/8/8/8/8/R2BK3 w - - 0 1')).toBe('mixed');
    // 14 points of pieces on one side is still a middlegame.
    expect(endgameKind('4k3/8/8/8/8/8/8/R2QKB2 w - - 0 1')).toBeNull();
  });
});

const NO_MOTIFS: ReviewMotifs = {
  fork: { found: 0, missed: 0, allowed: 0 },
  pin: { found: 0, missed: 0, allowed: 0 },
  'back-rank': { found: 0, missed: 0, allowed: 0 },
};
const PHASES: ReviewPhases = {
  endgame: { accuracySum: 0, moves: 0, loss: {} },
  opening: { accuracy: 90, name: 'Italian Game: Giuoco Piano', course: 'italian' },
  clock: { timed: false, flagged: false, fastErrors: 0 },
  botBeaten: null,
  color: 'white',
};
const review = (motifs: Partial<ReviewMotifs> = {}, phases: Partial<ReviewPhases> = {}): StoredReview => ({
  motifs: { ...NO_MOTIFS, ...motifs },
  phases: { ...PHASES, ...phases },
});

describe('weak spots', () => {
  it('scores tactics as (found + 1) / (found + missed + allowed + 2)', () => {
    const reviews = Array.from({ length: 20 }, (_, i) => review({ fork: { found: i < 2 ? 1 : 0, missed: i < 6 ? 1 : 0, allowed: 0 } }));
    expect(tacticSpot('fork', reviews)).toEqual({ score: 30, caption: 'You missed 6 forks in your last 20 games' });
    const backRank = [review({ 'back-rank': { found: 0, missed: 2, allowed: 1 } })];
    expect(tacticSpot('back-rank', backRank)).toEqual({ score: 20, caption: 'Missed 2, allowed 1' });
    expect(tacticSpot('pin', backRank)).toEqual({ score: 50, caption: 'No pins came up yet' });
  });

  it('names the worst kind of endgame and the opening played well', () => {
    const spots = weakSpots([
      review({}, { endgame: { accuracySum: 140, moves: 2, loss: { rook: 30, pawn: 12 } } }),
      review({}, { endgame: { accuracySum: 0, moves: 0, loss: {} }, opening: { accuracy: 70, name: 'Sicilian Defense', course: null } }),
    ]);
    const byId = Object.fromEntries(spots.map((s) => [s.id, s]));
    expect(byId.endgames).toEqual({ id: 'endgames', score: 70, caption: 'Rook endings drift to draws' });
    expect(byId.openings).toEqual({ id: 'openings', score: 80, caption: 'You know the Italian well' });
    expect(byId.clock).toEqual({ id: 'clock', score: null, caption: 'Play a timed game to see this' });
  });

  it('takes 15 per loss on time and 5 per quick mistake from the clock score', () => {
    const spots = weakSpots([
      review({}, { clock: { timed: true, flagged: true, fastErrors: 2 } }),
      review({}, { clock: { timed: true, flagged: false, fastErrors: 1 } }),
    ]);
    expect(spots.find((s) => s.id === 'clock')).toEqual({ id: 'clock', score: 70, caption: 'Lost 1 game on time' });
  });

  it('shortens opening names', () => {
    expect(shortOpening('Italian Game: Two Knights Defense')).toBe('Italian');
    expect(shortOpening('Queen’s Gambit Declined')).toBe('Queen’s Gambit Declined');
  });
});

describe('plan helpers', () => {
  it('weeks start on UTC Monday', () => {
    const monday = weekOf(Date.UTC(2026, 10, 30));
    expect(weekOf(Date.UTC(2026, 11, 6, 23, 59))).toBe(monday);
    expect(weekOf(Date.UTC(2026, 11, 7))).toBe(monday + 7);
    expect(new Date(monday * 86_400_000).getUTCDay()).toBe(1);
  });

  it('counts the practice streak across weeks', () => {
    const w = 20_000;
    expect(streakAfterFinish(0, null, w)).toBe(1);
    expect(streakAfterFinish(1, w - 7, w)).toBe(2);
    expect(streakAfterFinish(2, w, w)).toBe(2);
    expect(streakAfterFinish(5, w - 14, w)).toBe(1);
    expect(shownPracticeStreak(3, w - 7, w)).toBe(3);
    expect(shownPracticeStreak(3, w - 14, w)).toBe(0);
  });

  it('composes puzzles for the weakest tactic, the second-weakest area and a training game', async () => {
    const database = await createTestDb();
    const overview = new LearnService({ db: database.db }).overview('u');
    database.sqlite.close();
    const spots: WeakSpotView[] = [
      { id: 'forks', score: 42, caption: null },
      { id: 'back-rank', score: 48, caption: null },
      { id: 'endgames', score: 35, caption: null },
      { id: 'pins', score: 63, caption: null },
      { id: 'openings', score: 81, caption: null },
      { id: 'clock', score: 70, caption: null },
    ];
    const items = composePlan({ spots, overview, mainOpening: null, bestBotBeaten: 3 }, (t) => t === 'fork');
    expect(items[0]).toEqual({ kind: 'puzzles', theme: 'fork', count: 10, own: true });
    // Second weakest is forks, which a fresh player can't open yet (the unit is locked), so puzzles; that repeats
    // item 1, so the next area (back rank) is used: its lesson is locked too, so back-rank puzzles.
    expect(items[1]).toEqual({ kind: 'puzzles', theme: 'backRankMate', count: 10, own: false });
    expect(items[2]).toEqual({ kind: 'training', level: 4 });
    const noBot = composePlan({ spots, overview, mainOpening: null, bestBotBeaten: null }, () => false);
    expect(noBot[2]).toEqual({ kind: 'training', level: 2 });
  });
});

describe('own-game puzzle lines', () => {
  const line = (pv: string[], a: number, b: number | null): SearchResult => ({
    bestmove: pv[0] ?? null,
    lines: [
      { depth: 12, multipv: 1, score: { cp: a }, pv, nodes: null },
      ...(b === null ? [] : [{ depth: 12, multipv: 2, score: { cp: b }, pv: ['a1a2'], nodes: null }]),
    ],
  });

  it('keeps player moves while they clearly beat the second line and ends on a player move', async () => {
    // Nc7+ is far ahead of anything else; after Kd7, Nxa8 is too, and leaves a dead draw on the board, so the line stops.
    const answers = [line(['d5c7', 'e8d7'], 600, 0), line(['c7a8', 'd7c8'], 600, 100), line(['a8b6'], 50, 40)];
    const searched: string[][] = [];
    const result = await puzzleLine(async (moves) => {
      searched.push([...moves]);
      return answers[searched.length - 1]!;
    }, FORK);
    expect(result).toEqual(['d5c7', 'e8d7', 'c7a8']);
    expect(searched).toEqual([[], ['d5c7', 'e8d7']]);
  });

  it('stops when a later move is not clearly best', async () => {
    // With a black pawn left the game goes on, and the third move is no better than the second line.
    const answers = [line(['d5c7', 'e8d7'], 600, 0), line(['c7a8', 'd7c8'], 600, 100), line(['a8b6'], 50, 40)];
    let i = 0;
    const result = await puzzleLine(async () => answers[i++]!, 'r3k3/7p/8/3N4/8/8/8/4K3 w - - 0 1');
    expect(result).toEqual(['d5c7', 'e8d7', 'c7a8']);
    expect(i).toBe(3);
  });

  it('is empty when the first move is not clearly best', async () => {
    expect(await puzzleLine(async () => line(['d5c7', 'e8d7'], 120, 100), FORK)).toEqual([]);
  });
});

const SCHOLARS_MATE = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];

describe('learn.coach procedures', () => {
  let t: TestContext;
  let alice: TestUser;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.UTC(2026, 11, 4, 12));
    t = await createTestContext();
    alice = t.signIn('1', 'alice');
  });

  afterEach(() => {
    vi.useRealTimers();
    t.close();
  });

  function playBot(n: number): void {
    for (let i = 0; i < n; i++) {
      t.services.games.record({
        mode: 'standard',
        origin: 'computer',
        white: { kind: 'user', user: alice.user },
        black: { kind: 'ai', level: 2 },
        timeControl: null,
        initialFen: START_FEN,
        moves: SCHOLARS_MATE,
        moveTimes: null,
        result: '1-0',
        termination: 'checkmate',
        source: null,
        sessionId: null,
        guildId: null,
        createdAt: Date.now() - 1000 + i,
        endedAt: Date.now() + i,
        ownerId: alice.user.id,
      });
    }
  }

  it('opens weak spots and the plan after 5 analyzed games', async () => {
    playBot(4);
    let spots = await alice.api.learn.coach.weakSpots();
    expect(spots).toMatchObject({ analyzed: 0, pending: 4, spots: null });
    await t.services.coach.analysis.idle();
    spots = await alice.api.learn.coach.weakSpots();
    expect(spots).toMatchObject({ analyzed: 4, pending: 0, spots: null });
    expect((await alice.api.learn.coach.plan()).items).toBeNull();
    expect((await alice.api.learn.overview()).practice.tools.find((x) => x.id === 'weak-spots')?.open).toBe(false);

    playBot(1);
    await alice.api.learn.coach.weakSpots();
    await t.services.coach.analysis.idle();
    spots = await alice.api.learn.coach.weakSpots();
    expect(spots.analyzed).toBe(5);
    expect(spots.spots?.map((s) => s.id)).toEqual(['forks', 'back-rank', 'endgames', 'pins', 'openings', 'clock']);
    expect((await alice.api.learn.overview()).practice.tools.find((x) => x.id === 'weak-spots')?.open).toBe(true);

    const plan = await alice.api.learn.coach.plan();
    expect(plan.items).toHaveLength(3);
    // She beat the level 2 bot, so the training game is level 3.
    expect(plan.items![2]).toMatchObject({ kind: 'training', level: 3, done: false });
    const after = await alice.api.learn.coach.planStep({ step: 2 });
    expect(after.items![2]!.done).toBe(true);
    expect(after.done).toBe(false);
  });

  it('finishing the plan extends the practice streak once', async () => {
    playBot(5);
    await alice.api.learn.coach.weakSpots();
    await t.services.coach.analysis.idle();
    const plan = await alice.api.learn.coach.plan();
    for (const [i, item] of plan.items!.entries()) {
      if (item.kind === 'puzzles') {
        for (let n = 0; n < item.count; n++) {
          const { puzzle } = await alice.api.learn.puzzles.next({ theme: item.theme });
          await alice.api.learn.puzzles.result({ id: puzzle!.id, outcome: 'solved', ms: 1000 });
        }
      } else await alice.api.learn.coach.planStep({ step: i });
    }
    const done = await alice.api.learn.coach.plan();
    expect(done).toMatchObject({ done: true, practiceStreak: 1 });
    expect((await alice.api.learn.coach.plan()).practiceStreak).toBe(1);
  });

  it('rejects a plan step before there is a plan', async () => {
    await expect(alice.api.learn.coach.planStep({ step: 0 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('reviews a finished live game for players who use the coach, and wakes the screen', async () => {
    playBot(1);
    await alice.api.learn.coach.weakSpots();
    await t.services.coach.analysis.idle();
    const ticks = t.services.events.changes(`coach:${alice.user.id}`, undefined);
    playBot(1);
    t.services.events.emit('session.finished', {
      sessionId: 's1',
      mode: 'standard',
      roomId: null,
      guildId: null,
      origin: 'table',
      seats: [{ seatId: 'w', team: 'w', user: alice.user }],
      result: { kind: 'win', winners: ['w'], reason: 'checkmate' },
      gameIds: [],
      endedAt: Date.now(),
    } as never);
    await t.services.coach.analysis.idle();
    expect((await ticks.next()).done).toBe(false);
    ticks.close();
    expect((await alice.api.learn.coach.weakSpots()).analyzed).toBe(2);
  });
});
