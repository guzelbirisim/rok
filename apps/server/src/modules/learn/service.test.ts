import { type LearnOverview, SCHOOL, schoolItemId, skillItemId } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestContext, type TestContext, type TestUser } from '../../testing';

let t: TestContext;
let alice: TestUser;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.UTC(2026, 11, 4));
  t = await createTestContext();
  alice = t.signIn('1', 'alice');
});

afterEach(() => {
  vi.useRealTimers();
  t.close();
});

const pass = (item: string, stars = 3) => alice.api.learn.record({ item, outcome: 'pass', stars });

async function finishUnit(index: number, stars = 3): Promise<void> {
  const unit = SCHOOL[index];
  if (!unit) throw new Error('no unit');
  for (const l of unit.lessons) await pass(schoolItemId(unit.id, l.id), stars);
}

describe('learn progress', () => {
  it('needs a signed-in user', async () => {
    await expect(t.anon.learn.overview()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('gives a fresh player an empty overview', async () => {
    const o = await alice.api.learn.overview();
    expect(o.school.stars).toBe(0);
    expect(o.next?.label).toBe('Continue: How pieces move');
    expect(o.practice.puzzleLevel).toBe(600);
  });

  it('records lessons in order and keeps the best stars', async () => {
    let o = await pass('school/pieces/rook', 1);
    expect(o.school.units[0]?.lessons[0]).toMatchObject({ state: 'done', stars: 1 });
    o = await pass('school/pieces/rook', 3);
    expect(o.school.units[0]?.lessons[0]?.stars).toBe(3);
    // A worse replay never lowers it, and a failed try stores nothing.
    o = await pass('school/pieces/rook', 2);
    o = await alice.api.learn.record({ item: 'school/pieces/rook', outcome: 'fail', stars: 0 });
    expect(o.school.units[0]?.lessons[0]?.stars).toBe(3);
    expect(o.next).toMatchObject({ lesson: 'bishop' });
  });

  it('reaches the canvas state through the API', async () => {
    await finishUnit(0);
    await finishUnit(1);
    await finishUnit(2, 2);
    for (const id of ['double-attack', 'pawn-forks', 'queen-forks']) await pass(schoolItemId('forks', id));
    const o = await alice.api.learn.overview();
    expect(o.school.stars).toBe(8);
    expect(o.next).toMatchObject({ label: 'Continue: Forks', title: 'The knight fork' });
    expect(o.school.units[3]).toMatchObject({ state: 'current', done: 3, total: 6 });
  });

  it('rejects unknown ids and out-of-range values', async () => {
    await expect(pass('school/pieces/nope')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(pass('skill/gambits/1')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(alice.api.learn.record({ item: 'school/pieces/rook', outcome: 'pass', stars: 4 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(alice.api.learn.record({ item: 'school/pieces/rook', outcome: 'pass', stars: 0 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(alice.api.learn.record({ item: 'school/pieces/rook', outcome: 'pass' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(alice.api.learn.placement({ solved: 7 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('records any lesson, checkpoint or skill level, in any order', async () => {
    let o = await pass('school/forks/knight-fork');
    expect(o.school.units.find((u) => u.id === 'forks')?.lessons.find((l) => l.id === 'knight-fork')?.state).toBe('done');
    o = await pass('school/pins/checkpoint');
    expect(o.school.units.find((u) => u.id === 'pins')?.done).toBe(1);
    o = await alice.api.learn.record({ item: skillItemId('visualize', 3), outcome: 'pass', score: 9, total: 10 });
    expect(o.advanced.skills.find((s) => s.id === 'visualize')).toMatchObject({ levels: 1, passedLevels: [3], next: 1 });
    // Still the school first: no placement check, school unfinished.
    expect(o.home).toBe('school');
  });

  it('makes the placement check an optional skip ahead, and grades skill levels at 70%', async () => {
    const item = skillItemId('visualize', 1);
    expect((await alice.api.learn.placement({ solved: 4 })).passed).toBe(false);
    const placed = await alice.api.learn.placement({ solved: 5 });
    expect(placed.passed).toBe(true);
    expect(placed.overview).toMatchObject({ home: 'advanced', next: { kind: 'skill' }, advanced: { placementPassed: true } });

    // Score and total come together, and the score can't exceed the total.
    await expect(alice.api.learn.record({ item, outcome: 'pass', score: 7 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(alice.api.learn.record({ item, outcome: 'pass', score: 11, total: 10 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    let o = await alice.api.learn.record({ item, outcome: 'pass', score: 6, total: 10 });
    expect(o.advanced.skills.find((s) => s.id === 'visualize')?.levels).toBe(0);
    o = await alice.api.learn.record({ item, outcome: 'pass', score: 7, total: 10 });
    expect(o.advanced.skills.find((s) => s.id === 'visualize')?.levels).toBe(1);
    o = await alice.api.learn.record({ item: skillItemId('visualize', 2), outcome: 'pass', score: 8, total: 10 });
    expect(o.advanced.skills.find((s) => s.id === 'visualize')?.levels).toBe(2);
    expect(o.advanced.trainingLevel).toBe(1);
  });

  it('never lowers stars or passed levels after a worse or failed run', async () => {
    const stars = (o: LearnOverview, unit: string, lesson: string) =>
      o.school.units.find((u) => u.id === unit)?.lessons.find((l) => l.id === lesson)?.stars;
    await pass('school/forks/checkpoint', 3);
    await pass('school/pieces/rook', 2);
    let o = await alice.api.learn.record({ item: 'school/forks/checkpoint', outcome: 'fail', stars: 0 });
    expect(stars(o, 'forks', 'checkpoint')).toBe(3);
    o = await pass('school/pieces/rook', 1);
    expect(stars(o, 'pieces', 'rook')).toBe(2);

    const level = skillItemId('counting', 2);
    await alice.api.learn.record({ item: level, outcome: 'pass', score: 9, total: 10 });
    o = await alice.api.learn.record({ item: level, outcome: 'fail', score: 2, total: 10 });
    expect(o.advanced.skills.find((s) => s.id === 'counting')).toMatchObject({ levels: 1, passedLevels: [2] });

    await alice.api.learn.record({ item: 'drill/rook-mate', outcome: 'pass', stars: 3 });
    await alice.api.learn.record({ item: 'drill/rook-mate', outcome: 'fail', stars: 0 });
    expect(t.services.learn.bestStars(alice.user.id, 'drill')).toEqual({ 'drill/rook-mate': 3 });
  });

  it('keeps players apart', async () => {
    const bob = t.signIn('2', 'bob');
    await pass('school/pieces/rook');
    expect((await bob.api.learn.overview()).school.units[0]?.done).toBe(0);
  });

  it('counts weak-spot games from the coach provider', async () => {
    t.services.learn.analyzedGames = () => 5;
    const o = await alice.api.learn.overview();
    expect(o.practice.tools.find((tool) => tool.id === 'weak-spots')?.open).toBe(true);
  });

  it('reads best stars for one area, only the caller\u2019s own', async () => {
    const bob = t.signIn('2', 'bob');
    await alice.api.learn.record({ item: 'opening/italian', outcome: 'pass', stars: 2 });
    await alice.api.learn.record({ item: 'opening/italian', outcome: 'pass', stars: 1 });
    await alice.api.learn.record({ item: 'drill/queen-mate', outcome: 'pass', stars: 3 });
    await bob.api.learn.record({ item: 'opening/scotch', outcome: 'pass', stars: 3 });
    expect(t.services.learn.bestStars(alice.user.id, 'opening')).toEqual({ 'opening/italian': 2 });
    expect(t.services.learn.bestStars(alice.user.id, 'opening/')).toEqual({ 'opening/italian': 2 });
    expect(t.services.learn.bestStars(alice.user.id, 'open')).toEqual({});
    expect(t.services.learn.bestStars(bob.user.id, 'opening')).toEqual({ 'opening/scotch': 3 });
  });
});

describe('learn profile', () => {
  it('defaults, upserts and feeds the overview', async () => {
    const id = alice.user.id;
    expect(t.services.learn.profile(id)).toEqual({
      puzzleLevel: 600,
      puzzlesPlayed: 0,
      puzzleStreak: 0,
      bestPuzzleStreak: 0,
      practiceStreak: 0,
      lastPlanWeek: null,
    });
    t.services.learn.updateProfile(id, { puzzleLevel: 640, puzzleStreak: 2 });
    t.services.learn.updateProfile(id, { practiceStreak: 3 });
    expect(t.services.learn.profile(id)).toMatchObject({ puzzleLevel: 640, puzzleStreak: 2, practiceStreak: 3 });
    const o = await alice.api.learn.overview();
    expect(o.practice).toMatchObject({ puzzleLevel: 640, puzzleStreak: 2, practiceStreak: 3 });
    // Without the placement check or a finished school, Learn opens on the school.
    expect(o.home).toBe('school');
  });

  it('finds passes since a time, for that exact item', async () => {
    const id = alice.user.id;
    const start = Date.now();
    await alice.api.learn.record({ item: 'school/pieces/rook', outcome: 'fail', stars: 0 });
    expect(t.services.learn.passedSince(id, 'school/pieces/rook', start)).toBe(false);
    vi.setSystemTime(start + 1000);
    await pass('school/pieces/rook');
    expect(t.services.learn.passedSince(id, 'school/pieces/rook', start)).toBe(true);
    expect(t.services.learn.passedSince(id, 'school/pieces/rook', start + 2000)).toBe(false);
    expect(t.services.learn.passedSince(id, 'school/pieces/bishop', start)).toBe(false);
  });
});
