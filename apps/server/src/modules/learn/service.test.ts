import { SCHOOL, schoolItemId, skillItemId } from '@rok/shared';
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

  it('rejects lessons that are still locked', async () => {
    await expect(pass('school/pieces/bishop')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(pass('school/forks/knight-fork')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('opens Advanced training with the placement check and grades skill levels at 70%', async () => {
    const item = skillItemId('visualize', 1);
    await expect(alice.api.learn.record({ item, outcome: 'pass', score: 10, total: 10 })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect((await alice.api.learn.placement({ solved: 4 })).passed).toBe(false);
    const placed = await alice.api.learn.placement({ solved: 5 });
    expect(placed.passed).toBe(true);
    expect(placed.overview.home).toBe('advanced');

    // Score and total come together, and the score can't exceed the total.
    await expect(alice.api.learn.record({ item, outcome: 'pass', score: 7 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(alice.api.learn.record({ item, outcome: 'pass', score: 11, total: 10 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    // Level 3 before level 2 is locked.
    await expect(alice.api.learn.record({ item: skillItemId('visualize', 3), outcome: 'pass', score: 9, total: 10 })).rejects.toMatchObject(
      {
        code: 'FORBIDDEN',
      },
    );

    let o = await alice.api.learn.record({ item, outcome: 'pass', score: 6, total: 10 });
    expect(o.advanced.skills.find((s) => s.id === 'visualize')?.levels).toBe(0);
    o = await alice.api.learn.record({ item, outcome: 'pass', score: 7, total: 10 });
    expect(o.advanced.skills.find((s) => s.id === 'visualize')?.levels).toBe(1);
    o = await alice.api.learn.record({ item: skillItemId('visualize', 2), outcome: 'pass', score: 8, total: 10 });
    expect(o.advanced.skills.find((s) => s.id === 'visualize')?.levels).toBe(2);
    expect(o.advanced.trainingLevel).toBe(1);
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
    // A profile row without placement keeps Advanced locked.
    expect(o.advanced.open).toBe(false);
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
