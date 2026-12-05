import { SCHOOL, schoolItemId, skillItemId, type UnitId } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { buildOverview, type ProgressState } from './overview';

function state(over: Partial<ProgressState> = {}): ProgressState {
  return {
    stars: new Map(),
    passed: new Set(),
    placementPassed: false,
    puzzleLevel: 600,
    puzzleStreak: 0,
    practiceStreak: 0,
    analyzedGames: 0,
    ...over,
  };
}

/** Stars per lesson for the first lessons of a unit. */
function unit(stars: Map<string, number>, id: UnitId, lessonStars: number[]): void {
  const lessons = SCHOOL.find((u) => u.id === id)?.lessons ?? [];
  lessonStars.forEach((s, i) => {
    const lesson = lessons[i];
    if (lesson) stars.set(schoolItemId(id, lesson.id), s);
  });
}

/** The canvas: units 1 and 2 at 3 stars, unit 3 at 2, Forks 3 of 6. */
function canvasStars(): Map<string, number> {
  const stars = new Map<string, number>();
  unit(stars, 'pieces', [3, 3, 3, 3, 3, 3]);
  unit(stars, 'captures', [3, 3, 3, 3, 3, 3]);
  unit(stars, 'mates', [3, 2, 2, 2, 2, 2]);
  unit(stars, 'forks', [3, 2, 3]);
  return stars;
}

function allSchool(): Map<string, number> {
  const stars = new Map<string, number>();
  for (const u of SCHOOL)
    unit(
      stars,
      u.id,
      u.lessons.map(() => 3),
    );
  return stars;
}

describe('buildOverview', () => {
  it('opens everything for a fresh player and recommends the rook lesson', () => {
    const o = buildOverview(state());
    expect(o.school.stars).toBe(0);
    expect(o.school.maxStars).toBe(18);
    expect(o.school.units.map((u) => u.state)).toEqual(['current', 'open', 'open', 'open', 'open', 'open']);
    expect(o.school.units[0]?.lessons.map((l) => l.state)).toEqual(['next', 'open', 'open', 'open', 'open', 'open']);
    // Every unit recommends its own first lesson, checkpoints included in the open list.
    expect(o.school.units[5]?.lessons.map((l) => l.state)).toEqual(['next', 'open', 'open', 'open', 'open', 'open']);
    expect(o.next).toMatchObject({ kind: 'lesson', unit: 'pieces', lesson: 'rook', label: 'Continue: How pieces move' });
    expect(o.home).toBe('school');
    expect(o.advanced.skills.filter((s) => s.state === 'open')).toHaveLength(11);
    expect(o.advanced.skills.find((s) => s.id === 'visualize')).toMatchObject({ levels: 0, passedLevels: [], next: 1 });
    expect(o.practice.tools.map((t) => [t.id, t.open])).toEqual([
      ['puzzles', true],
      ['drills', true],
      ['training', true],
      ['weak-spots', false],
      ['openings', true],
    ]);
    expect(o.practice.tools.find((t) => t.id === 'weak-spots')?.note).toBe('0 of 5 games analyzed');
  });

  it('matches the canvas: 8 of 18, Continue: Forks, 3 of 6, up next the knight fork', () => {
    const o = buildOverview(state({ stars: canvasStars() }));
    expect(o.school.stars).toBe(8);
    expect(o.school.units.map((u) => u.stars)).toEqual([3, 3, 2, null, null, null]);
    expect(o.school.units.map((u) => u.state)).toEqual(['done', 'done', 'done', 'current', 'open', 'open']);
    const forks = o.school.units[3];
    expect([forks?.done, forks?.total]).toEqual([3, 6]);
    expect(o.next).toEqual({
      kind: 'lesson',
      unit: 'forks',
      lesson: 'knight-fork',
      label: 'Continue: Forks',
      title: 'The knight fork',
      summary: 'One knight, two targets.',
      steps: 4,
      minutes: 5,
    });
  });

  it('recommends the first unfinished unit and lesson when a player jumped ahead', () => {
    const stars = new Map([
      [schoolItemId('pins', 'pins'), 2],
      [schoolItemId('pieces', 'rook'), 3],
    ]);
    const o = buildOverview(state({ stars }));
    expect(o.school.units.map((u) => u.state)).toEqual(['current', 'open', 'open', 'open', 'open', 'open']);
    expect(o.school.units[0]?.lessons.map((l) => l.state)).toEqual(['done', 'next', 'open', 'open', 'open', 'open']);
    expect(o.school.units[4]?.lessons.map((l) => l.state)).toEqual(['done', 'next', 'open', 'open', 'open', 'open']);
    expect(o.next).toMatchObject({ kind: 'lesson', unit: 'pieces', lesson: 'bishop' });
  });

  it('names everything in the player language', () => {
    const o = buildOverview(state({ stars: canvasStars() }), 'tr');
    expect(o.school.units[3]?.title).toBe('Çatallar');
    expect(o.next).toMatchObject({ label: 'Devam et: Çatallar', title: 'At çatalı' });
    expect(o.advanced.skills.find((s) => s.id === 'visualize')?.title).toBe('Tahtayı gözünde canlandır');
    expect(o.practice.tools.find((t) => t.id === 'weak-spots')?.note).toBe('5 oyunun 0 tanesi analiz edildi');
  });

  it('recommends the lowest skill once the school is finished', () => {
    const passed = new Set([skillItemId('visualize', 1), skillItemId('counting', 1)]);
    const o = buildOverview(state({ stars: allSchool(), passed }));
    expect(o.school.finished).toBe(true);
    expect(o.school.stars).toBe(18);
    expect(o.home).toBe('advanced');
    expect(o.next).toEqual({ kind: 'skill', skill: 'guess', level: 1, label: 'Continue: Guess the move', title: 'Guess the move' });
  });

  it('moves the recommendation to Advanced training after the placement check, school unfinished', () => {
    const o = buildOverview(state({ placementPassed: true }));
    expect(o.home).toBe('advanced');
    expect(o.advanced.skills.filter((s) => s.state === 'open')).toHaveLength(11);
    expect(o.advanced.skills.filter((s) => s.state === 'later')).toHaveLength(5);
    expect(o.next).toMatchObject({ kind: 'skill', skill: 'visualize', level: 1 });
    // The school stays as it was: open, with its own recommendation.
    expect(o.school.units[0]?.state).toBe('current');
  });

  it('recommends the lowest level not passed when levels were played out of order', () => {
    const passed = new Set([skillItemId('counting', 3), skillItemId('counting', 1)]);
    const counting = buildOverview(state({ passed })).advanced.skills.find((s) => s.id === 'counting');
    expect(counting).toMatchObject({ levels: 2, passedLevels: [1, 3], next: 2 });
  });

  it('counts passed levels and halves them for the training level (canvas: 24 levels, level 12)', () => {
    const bars: Record<string, number> = {
      visualize: 3,
      counting: 4,
      guess: 2,
      structures: 2,
      'good-bad-pieces': 1,
      threats: 2,
      'key-squares': 3,
      opposition: 2,
      'rook-endings': 0,
      repertoire: 2,
      traps: 2,
    };
    const passed = new Set(Object.entries(bars).flatMap(([id, n]) => Array.from({ length: n }, (_, i) => skillItemId(id, i + 1))));
    // A level passed out of order counts too.
    passed.add(skillItemId('rook-endings', 2));
    const o = buildOverview(state({ placementPassed: true, passed }));
    expect(Object.fromEntries(o.advanced.skills.filter((s) => s.state === 'open').map((s) => [s.id, s.levels]))).toEqual({
      ...bars,
      'rook-endings': 1,
    });
    expect(o.advanced.trainingLevel).toBe(12);
  });

  it('opens weak spots at 5 analyzed games', () => {
    expect(buildOverview(state({ analyzedGames: 4 })).practice.tools.find((t) => t.id === 'weak-spots')).toEqual({
      id: 'weak-spots',
      open: false,
      note: '4 of 5 games analyzed',
    });
    expect(buildOverview(state({ analyzedGames: 9 })).practice.tools.find((t) => t.id === 'weak-spots')?.open).toBe(true);
  });
});
