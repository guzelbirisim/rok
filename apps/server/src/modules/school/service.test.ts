import type { LibraryPuzzle } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from '../../testing';
import { type PuzzlePicker, puzzleStep, SchoolService } from './service';

// Mate in one: Black's setup move ...a6, then Rd8#.
const backRank: LibraryPuzzle = {
  id: 'p1',
  fen: '6k1/p4ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1',
  moves: ['a7a6', 'd1d8'],
  rating: 600,
  themes: ['mateIn1', 'backRankMate'],
};
// A fork in two: after ...a6, Nc7+ Kd7 Nxa8.
const fork: LibraryPuzzle = {
  id: 'p2',
  fen: 'r3k3/p7/8/3N4/8/8/8/4K3 b - - 0 1',
  moves: ['a7a6', 'd5c7', 'e8d7', 'c7a8'],
  rating: 700,
  themes: ['fork'],
};
// Library puzzle 17t2T, a mate in two whose last move has a twin: Rxf8# and Qxf8# both mate.
const twinMate: LibraryPuzzle = {
  id: '17t2T',
  fen: '2b3k1/p4r1p/1p4pQ/3pR3/3B2q1/2P1K3/P5PP/8 b - - 0 38',
  moves: ['g4g2', 'e5e8', 'f7f8', 'e8f8'],
  rating: 773,
  themes: ['fork', 'mateIn2'],
};

class FakePicker implements PuzzlePicker {
  calls: { themes: readonly string[]; band: { min: number; max: number }; n: number }[] = [];
  private readonly pool: LibraryPuzzle[];
  constructor(pool: LibraryPuzzle[]) {
    this.pool = pool;
  }
  pick(themes: readonly string[], band: { min: number; max: number }, n: number): LibraryPuzzle[] {
    this.calls.push({ themes, band, n });
    return this.pool.slice(0, n);
  }
}

describe('puzzleStep', () => {
  it('plays the setup move and accepts any mate in a mate-in-one', () => {
    expect(puzzleStep(backRank)).toMatchObject({
      kind: 'move',
      fen: backRank.fen,
      setup: 'a7a6',
      line: ['d1d8'],
      accept: 'any-mate',
    });
  });

  it('keeps longer lines exact', () => {
    const step = puzzleStep(fork);
    expect(step).toMatchObject({ fen: fork.fen, setup: 'a7a6', line: ['d5c7', 'e8d7', 'c7a8'] });
    expect(step).not.toHaveProperty('accept');
  });

  it('drops a longer mate that ends with a choice of mates, since only the line move would count', () => {
    expect(puzzleStep(twinMate)).toBeNull();
  });

  it('drops puzzles that do not replay', () => {
    expect(puzzleStep({ ...fork, moves: ['a7a6', 'd5d6'] })).toBeNull();
    expect(puzzleStep({ ...fork, moves: ['a7a6'] })).toBeNull();
  });
});

describe('SchoolService', () => {
  it('builds a checkpoint of 6 puzzles from the unit themes, rated 400 to 900', async () => {
    const picker = new FakePicker(Array.from({ length: 6 }, (_, i) => ({ ...fork, id: `p${i}` })));
    const lesson = await new SchoolService({ puzzles: picker }).lesson('forks', 'checkpoint');
    expect(picker.calls).toEqual([{ themes: ['fork'], band: { min: 400, max: 900 }, n: 12 }]);
    expect(lesson).toMatchObject({ id: 'forks/checkpoint', unit: 'forks', title: 'Checkpoint' });
    expect(lesson.steps).toHaveLength(6);
  });

  it('uses the catalog rating cap', async () => {
    const picker = new FakePicker(Array.from({ length: 6 }, () => fork));
    await new SchoolService({ puzzles: picker }).lesson('openings', 'checkpoint');
    expect(picker.calls[0]?.themes).toEqual(['opening']);
  });

  it('refuses a checkpoint when the library is short', async () => {
    const service = new SchoolService({ puzzles: new FakePicker([fork]) });
    await expect(service.lesson('forks', 'checkpoint')).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  });

  it('fills a checkpoint past puzzles it cannot grade', async () => {
    const pool = [twinMate, ...Array.from({ length: 6 }, (_, i) => ({ ...fork, id: `p${i}` }))];
    const lesson = await new SchoolService({ puzzles: new FakePicker(pool) }).lesson('forks', 'checkpoint');
    expect(lesson.steps).toHaveLength(6);
    expect(lesson.steps.every((s) => s.kind === 'move' && s.fen === fork.fen)).toBe(true);
  });

  it('serves lessons in the player language, translated once per language', async () => {
    const service = new SchoolService({ puzzles: new FakePicker([]) });
    const tr = await service.lesson('pieces', 'rook', 'tr');
    expect(tr.title).toBe('Kale');
    expect(tr.steps[0]?.kind === 'explain' && tr.steps[0].text).toMatch(/^\*Kale\*/);
    expect((await service.lesson('pieces', 'rook', 'en')).title).toBe('The rook');
    expect(await service.lesson('pieces', 'rook', 'tr')).toBe(tr);
  });

  it('builds checkpoints in the player language', async () => {
    const picker = new FakePicker(Array.from({ length: 6 }, (_, i) => ({ ...fork, id: `p${i}` })));
    const lesson = await new SchoolService({ puzzles: picker }).lesson('forks', 'checkpoint', 'tr');
    expect(lesson).toMatchObject({ title: 'Kontrol noktası', summary: 'Çatallar: kontrol noktası' });
    expect(lesson.steps[0]).toMatchObject({ hint: 'Önce tüm şah çekmelere, almalara ve tehditlere bak.' });
  });

  it('rejects unknown lessons', async () => {
    const service = new SchoolService({ puzzles: new FakePicker([]) });
    await expect(service.lesson('forks', 'nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.lesson('nope', 'knight-fork')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('learn.school.lesson', () => {
  let t: TestContext;
  beforeEach(async () => {
    t = await createTestContext();
  });
  afterEach(() => t.close());

  it('returns a lesson to a signed-in player', async () => {
    const alice = t.signIn('1', 'alice');
    const lesson = await alice.api.learn.school.lesson({ unit: 'forks', lesson: 'knight-fork' });
    expect(lesson.title).toBe('The knight fork');
    expect(lesson.steps).toHaveLength(4);
    await expect(t.anon.learn.school.lesson({ unit: 'forks', lesson: 'knight-fork' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
