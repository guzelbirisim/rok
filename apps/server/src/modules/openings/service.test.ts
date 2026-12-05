import { replayMoves, type SearchRequest, type SearchResult, START_FEN } from '@rok/rules';
import type { GameRecord, LibraryPuzzle } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEngine, firstLegalMove } from '../../engine/testing';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { courses } from './courses';
import { epdOf } from './lines';
import { OpeningsService } from './service';

let t: TestContext;
let alice: TestUser;
let engine: FakeEngine;
const DAY = 24 * 60 * 60 * 1000;
const start = Date.UTC(2026, 11, 4, 12);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
  engine = new FakeEngine();
  t = await createTestContext({ engine });
  alice = t.signIn('1', 'alice');
});

afterEach(() => {
  vi.useRealTimers();
  t.close();
});

const ITALIAN = courses().get('italian');
if (!ITALIAN) throw new Error('no Italian course');

function recordGame(moves: string[], aliceWhite = true, extra: Partial<GameRecord> = {}): string {
  const me = { kind: 'user' as const, user: alice.user };
  const bot = { kind: 'ai' as const, level: 3 };
  return t.services.games.record({
    mode: 'standard',
    origin: 'computer',
    white: aliceWhite ? me : bot,
    black: aliceWhite ? bot : me,
    timeControl: null,
    initialFen: START_FEN,
    moves,
    moveTimes: null,
    result: '1-0',
    termination: 'resign',
    source: null,
    sessionId: null,
    guildId: null,
    createdAt: Date.now(),
    endedAt: Date.now(),
    ownerId: alice.user.id,
    ...extra,
  }).id;
}

/** An engine whose best move is `best` in the given positions and the played move elsewhere; played moves there score `cp` for the opponent. */
function engineAgreeingExcept(best: Record<string, string>, cp: number) {
  return (req: SearchRequest): SearchResult => {
    const epd = epdOf(req.fen);
    if (req.moves?.length) return { bestmove: null, lines: [{ depth: 16, multipv: 1, score: { cp }, pv: [], nodes: null }] };
    const move = best[epd] ?? firstLegalMove(req).bestmove;
    return { bestmove: move ?? null, lines: [{ depth: 16, multipv: 1, score: { cp: 0 }, pv: move ? [move] : [], nodes: null }] };
  };
}

describe('opening courses', () => {
  it('lists the ten courses with progress', async () => {
    const list = await alice.api.learn.openings.courses();
    expect(list).toHaveLength(10);
    expect(list.find((c) => c.id === 'italian')).toMatchObject({ color: 'white', ownMoves: 9, learned: 0, stars: 0, inRepertoire: false });
    expect(list.find((c) => c.id === 'qgd')?.color).toBe('black');
  });

  it('explains every own move and names the popular alternatives', async () => {
    const course = await alice.api.learn.openings.course({ id: 'italian' });
    const bc4 = course.steps[4];
    expect(bc4).toMatchObject({ san: 'Bc4', own: true, number: '3.' });
    expect(bc4?.text).toContain('f7');
    expect(bc4?.popular.find((p) => p.uci === 'f1c4')?.name).toBe('Italian Game');
    expect(bc4?.popular.find((p) => p.uci === 'f1b5')?.name).toBe('Ruy Lopez');
    expect(course.steps[5]).toMatchObject({ own: false, text: null, popular: [] });
  });

  it('learns a move after two right quiz answers on different days', async () => {
    const quiz = (correct: boolean) => alice.api.learn.openings.quiz({ course: 'italian', ply: 4, correct });
    expect(await quiz(true)).toEqual({ learned: false, learnedMoves: 0 });
    expect(await quiz(true)).toEqual({ learned: false, learnedMoves: 0 });
    vi.setSystemTime(start + DAY);
    expect(await quiz(true)).toEqual({ learned: true, learnedMoves: 1 });
    const course = await alice.api.learn.openings.course({ id: 'italian' });
    expect(course.learned).toBe(1);
    expect(course.steps[4]?.learned).toBe(true);
    await expect(alice.api.learn.openings.quiz({ course: 'italian', ply: 5, correct: true })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('shows the best quiz stars recorded through learn.record', async () => {
    await alice.api.learn.record({ item: 'opening/italian', outcome: 'pass', stars: 2 });
    expect((await alice.api.learn.openings.courses()).find((c) => c.id === 'italian')?.stars).toBe(2);
  });
});

describe('repertoire', () => {
  it('adds a course as a line with a card per own move, due today', async () => {
    const view = await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    expect(view.lines).toEqual([
      expect.objectContaining({
        name: 'Italian Game',
        versus: 'vs 1...e5',
        keyMove: '3.Bc4',
        positions: 9,
        due: 9,
        learned: false,
        source: 'course:italian',
      }),
    ]);
    expect(view.dueCount).toBe(9);
    expect(view.due[0]).toMatchObject({ title: 'Italian Game: first move', box: 1, lastMove: null });
    expect((await alice.api.learn.openings.courses()).find((c) => c.id === 'italian')?.inRepertoire).toBe(true);
    await expect(alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('schedules reviews across days with Leitner boxes', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    const startEpd = epdOf(START_FEN);
    const right = await alice.api.learn.repertoire.answer({ epd: startEpd, uci: 'e2e4' });
    expect(right).toMatchObject({ correct: true, box: 2, inDays: 3, dueCount: 8 });

    const nf3 = ITALIAN.steps[2];
    if (!nf3) throw new Error('no step');
    const wrong = await alice.api.learn.repertoire.answer({ epd: nf3.epd, uci: 'f1c4' });
    expect(wrong).toMatchObject({ correct: false, box: 1, inDays: 1, dueCount: 7, expected: [{ uci: 'g1f3', san: 'Nf3' }] });

    vi.setSystemTime(start + DAY);
    expect((await alice.api.learn.repertoire.due()).map((c) => c.epd)).toContain(nf3.epd);
    vi.setSystemTime(start + 3 * DAY);
    const due = await alice.api.learn.repertoire.due();
    expect(due.map((c) => c.epd)).toContain(startEpd);
    expect((await alice.api.learn.repertoire.answer({ epd: startEpd, uci: 'e2e4' })).inDays).toBe(7);
  });

  it('merges shared positions and removes only orphaned cards', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    let view = await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'ruy-lopez' });
    // Shared positions: before 1.e4, before 2.Nf3, and after 2...Nc6, where both 3.Bc4 and 3.Bb5 now count.
    expect(view.dueCount).toBe(15);
    const afterNc6 = ITALIAN.steps[4]?.epd ?? '';
    expect((await alice.api.learn.repertoire.answer({ epd: afterNc6, uci: 'f1b5' })).correct).toBe(true);
    const ruy = view.lines.find((l) => l.source === 'course:ruy-lopez');
    view = await alice.api.learn.repertoire.removeLine({ lineId: ruy?.id ?? '' });
    expect(view.dueCount).toBe(8);
    expect(view.lines).toHaveLength(1);
    // The shared card stays, with only the Italian's move.
    expect((await alice.api.learn.repertoire.answer({ epd: afterNc6, uci: 'f1b5' })).correct).toBe(false);
  });

  it('keeps players apart', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    const bob = t.signIn('2', 'bob');
    expect((await bob.api.learn.repertoire.get()).dueCount).toBe(0);
    await expect(bob.api.learn.repertoire.answer({ epd: epdOf(START_FEN), uci: 'e2e4' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('names course lines in the viewer language and keeps the stored name in English', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    const en = t.services.openings.repertoire(alice.user.id, 'en');
    expect(en.lines[0]?.name).toBe('Italian Game');
    expect(en.due[0]?.title).toBe('Italian Game: first move');
    const tr = t.services.openings.repertoire(alice.user.id, 'tr');
    expect(tr.lines[0]?.name).toBe('İtalyan Oyunu');
    expect(tr.due[0]?.title).toBe('İtalyan Oyunu: ilk hamle');
  });

  it('raises the repertoire skill as cards reach box 2, without any placement check', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    const skill = async () => (await alice.api.learn.overview()).advanced.skills.find((s) => s.id === 'repertoire')?.levels;
    expect(await skill()).toBe(0);
    for (const step of ITALIAN.steps.filter((s) => s.own).slice(0, 5))
      await alice.api.learn.repertoire.answer({ epd: step.epd, uci: step.uci });
    expect(await skill()).toBe(1);
    expect((await alice.api.learn.repertoire.get()).level).toBe(1);
  });

  it('builds a line from a game and warns about moves Stockfish dislikes', async () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 h6? leaves the book after 4.Ng5.
    const game = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'h7h6', 'g5f7'];
    const id = recordGame(game);
    const positions = [START_FEN, ...replayMoves(START_FEN, game).steps.map((s) => s.fen)];
    const before4 = epdOf(positions[6] ?? '');
    const played = Object.fromEntries(game.map((m, i) => [epdOf(positions[i] ?? ''), m]));
    engine.respond = engineAgreeingExcept({ ...played, [before4]: 'd2d3' }, 400);

    const preview = await alice.api.learn.repertoire.fromGame({ gameId: id });
    expect(preview).toMatchObject({ color: 'white', moves: game.slice(0, 7), sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'] });
    expect(preview.name).toMatch(/^Italian Game: Two Knights Defense/);
    expect(preview.warnings).toEqual([
      { ply: 6, played: { uci: 'f3g5', san: 'Ng5' }, best: { uci: 'd2d3', san: 'd3' }, drop: expect.any(Number) },
    ]);
    expect(preview.warnings[0]?.drop).toBeGreaterThanOrEqual(8);
    // Only own moves were searched.
    expect(engine.requests.every((r) => epdOf(r.fen).split(' ')[1] === 'w')).toBe(true);

    const view = await alice.api.learn.repertoire.addLine({
      kind: 'moves',
      color: 'white',
      moves: preview.moves,
      name: preview.name,
      source: `game:${id}`,
    });
    expect(view.lines[0]).toMatchObject({ positions: 4, versus: 'vs 1...e5' });
  });

  it('only builds lines from your own games', async () => {
    const id = recordGame(['e2e4', 'e7e5']);
    const bob = t.signIn('2', 'bob');
    await expect(bob.api.learn.repertoire.fromGame({ gameId: id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await alice.api.learn.repertoire.games()).map((g) => g.id)).toEqual([id]);
  });

  it('leaves Chaos games out: never offered, refused as a line, and no notices', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    const standard = recordGame(['e2e4', 'e7e5']);
    // A plain-looking Chaos game: same start, but engine move ids chess.js can't read (castling as king + rook square).
    const chaosGame = recordGame(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'e1h1'], true, {
      mode: 'chaos',
      meta: { chaos: { variant: 'atomic', guests: false, fog: false, draft: false, label: 'Chaos · Atomic', reason: 'explosion' } },
    });
    expect((await alice.api.learn.repertoire.games()).map((g) => g.id)).toEqual([standard]);
    await expect(alice.api.learn.repertoire.fromGame({ gameId: chaosGame })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await t.services.openings.checkGame(alice.user.id, chaosGame);
    expect((await alice.api.learn.repertoire.get()).notices).toEqual([]);
    expect(engine.requests).toEqual([]);
  });
});

describe('repertoire notices', () => {
  it('makes a left-line card due today after a reviewed game', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    const bc4 = ITALIAN.steps[4];
    if (!bc4) throw new Error('no step');
    await alice.api.learn.repertoire.answer({ epd: bc4.epd, uci: 'f1c4' });
    const id = recordGame(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6']);
    t.services.events.emit('coach.reviewed', { userId: alice.user.id, gameId: id });
    await vi.waitFor(async () => expect((await alice.api.learn.repertoire.get()).notices).toHaveLength(1));
    const view = await alice.api.learn.repertoire.get();
    expect(view.notices[0]).toMatchObject({ kind: 'left-line', suggested: { uci: 'f1c4', san: 'Bc4' }, line: null });
    expect(view.notices[0]?.text).toBe('Against Bot level 3 you played 3.Bb5. Your repertoire plays 3.Bc4, so that position is due today.');
    expect((await alice.api.learn.repertoire.due()).map((c) => c.epd)).toContain(bc4.epd);

    // Once per game.
    await t.services.openings.checkGame(alice.user.id, id);
    expect((await alice.api.learn.repertoire.dismiss({ noticeId: view.notices[0]?.id ?? '' })).notices).toEqual([]);
  });

  it('offers the engine move when the opponent leaves the repertoire, and adds it', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    const game = ['e2e4', 'e7e5', 'g1f3', 'd7d6', 'd2d4', 'e5d4'];
    const id = recordGame(game);
    engine.respond = (req) =>
      epdOf(req.fen) === epdOf(replayMoves(START_FEN, game.slice(0, 4)).chess.fen())
        ? { bestmove: 'd2d4', lines: [{ depth: 16, multipv: 1, score: { cp: 40 }, pv: ['d2d4'], nodes: null }] }
        : firstLegalMove(req);
    await t.services.openings.checkGame(alice.user.id, id);
    const notice = (await alice.api.learn.repertoire.get()).notices[0];
    expect(notice).toMatchObject({ kind: 'uncovered', suggested: { uci: 'd2d4', san: 'd4' }, line: game.slice(0, 5) });
    expect(notice?.text).toBe("Bot level 3 played 2...d6, which your repertoire doesn't cover. Stockfish suggests 3.d4.");
    expect(engine.requests.at(-1)?.depth).toBe(16);

    const view = await alice.api.learn.repertoire.addLine({
      kind: 'moves',
      color: 'white',
      moves: notice?.line ?? [],
      name: 'Philidor Defense',
      source: `notice:${notice?.id}`,
    });
    expect(view.notices).toEqual([]);
    expect(view.lines).toHaveLength(2);
  });

  it('stays quiet when the game follows the repertoire', async () => {
    await alice.api.learn.repertoire.addLine({ kind: 'course', course: 'italian' });
    const id = recordGame(ITALIAN.steps.map((s) => s.uci).concat(['f6g4']));
    await t.services.openings.checkGame(alice.user.id, id);
    expect((await alice.api.learn.repertoire.get()).notices).toEqual([]);
  });
});

describe('openingOf', () => {
  it('names a game and finds the course it followed, for the right side', () => {
    const moves = ITALIAN.steps.slice(0, 9).map((s) => s.uci);
    expect(t.services.openings.openingOf(moves, 'white')).toMatchObject({
      name: 'Italian Game: Classical Variation, Giuoco Pianissimo',
      course: 'italian',
    });
    expect(t.services.openings.openingOf(moves, 'black')?.course).toBe('italian-black');
    expect(t.services.openings.openingOf(['e2e4', 'e7e5', 'g1f3'], 'white')).toMatchObject({ name: "King's Knight Opening", course: null });
    expect(t.services.openings.openingOf(['a2a3', 'h7h6', 'h2h3', 'a7a6', 'a3a4'], 'white')).toMatchObject({ course: null });
  });
});

describe('opening traps', () => {
  it('serves two traps and fills the level with opening puzzles', async () => {
    const asked: unknown[] = [];
    const puzzle: LibraryPuzzle = { id: 'p1', fen: START_FEN, moves: ['e2e4', 'e7e5'], rating: 700, themes: ['opening'] };
    const service = new OpeningsService({
      db: t.services.db,
      engine,
      games: t.services.games,
      learn: t.services.learn,
      events: t.services.events,
      pickPuzzles: (themes, band, n) => {
        asked.push({ themes, band, n });
        return Array.from({ length: n }, (_, i) => ({ ...puzzle, id: `p${i}` }));
      },
    });
    const level = service.trapLevel(1);
    expect(level.traps.map((l) => l.title)).toEqual(["Scholar's mate", 'The Caro-Kann smother']);
    expect(level.total).toBe(10);
    expect(asked).toEqual([{ themes: ['opening'], band: { min: 600, max: 900 }, n: 6 }]);
  });
});
