import fs from 'node:fs';
import { uciToMove } from '@rok/rules';
import { LIBRARY_THEMES, type LibraryPuzzle } from '@rok/shared';
import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../../db/client';
import { createTestDb } from '../../db/testing';
import { createTestContext, type TestContext } from '../../testing';
import { LearnService } from '../learn/service';
import { LIBRARY_URL, PuzzleIndex, pickNear, readLibraryFile } from './library';
import { pickPlacement, placementGroups } from './placement';
import { PuzzlesService } from './service';

// A legal two-move puzzle (setup, then the answer); only ratings and themes matter here.
const puzzle = (id: string, rating: number, themes: string[] = ['fork']): LibraryPuzzle => ({
  id,
  fen: '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1',
  moves: ['e8d7', 'e2e4'],
  rating,
  themes,
});

const LIBRARY = [
  puzzle('a', 500),
  puzzle('b', 560),
  puzzle('c', 640),
  puzzle('d', 700),
  puzzle('e', 900),
  puzzle('p', 600, ['pin']),
  puzzle('far', 1100, ['skewer']),
];

describe('pickNear', () => {
  const index = new PuzzleIndex(LIBRARY);

  it('stays within 75 of the level first', () => {
    const picks = new Set([0, 0.5, 0.99].map((r) => pickNear(index, 'fork', 600, new Set(), () => r)?.id));
    expect(picks).toEqual(new Set(['b', 'c']));
  });

  it('widens by 75 at a time when the near puzzles are done', () => {
    expect(pickNear(index, 'fork', 600, new Set(['b', 'c']), () => 0)?.id).toBe('a');
    expect(pickNear(index, 'fork', 600, new Set(['a', 'b', 'c', 'd']), () => 0)?.id).toBe('e');
  });

  it('stops at 400 away', () => {
    expect(pickNear(index, 'skewer', 600, new Set(), () => 0)).toBeNull();
    expect(pickNear(index, 'skewer', 700, new Set(), () => 0)?.id).toBe('far');
  });

  it('mixes every theme', () => {
    expect(index.range('mix', 600, 600).map((p) => p.id)).toEqual(['p']);
  });
});

describe('PuzzlesService', () => {
  let database: Database;
  let service: PuzzlesService;
  let now = 1_000;

  beforeEach(async () => {
    database = await createTestDb();
    const learn = new LearnService({ db: database.db });
    service = new PuzzlesService({ db: database.db, learn, library: () => LIBRARY, random: () => 0, now: () => now });
  });

  afterEach(() => database.sqlite.close());

  it('never serves a finished puzzle again', () => {
    const served: string[] = [];
    for (let i = 0; i < 5; i++) {
      const next = service.next('u', 'fork').puzzle;
      if (!next) break;
      served.push(next.id);
      service.result('u', { id: next.id, outcome: 'solved', ms: 1000 });
    }
    expect(new Set(served).size).toBe(served.length);
    expect(served.length).toBe(5);
    expect(service.next('u', 'fork').puzzle).toBeNull();
  });

  it('rates a result once and keeps streaks', () => {
    // Level 600 vs puzzle b at 560: solved earns 40 * (1 - 0.557) = 18.
    expect(service.result('u', { id: 'b', outcome: 'solved', ms: 1 })).toEqual({
      profile: { level: 618, played: 1, streak: 1, best: 1 },
      delta: 18,
    });
    // A repeat changes nothing.
    expect(service.result('u', { id: 'b', outcome: 'failed', ms: 1 }).delta).toBe(0);
    service.result('u', { id: 'c', outcome: 'hint', ms: 1 });
    expect(service.next('u', 'fork').profile.streak).toBe(1);
    const failed = service.result('u', { id: 'a', outcome: 'failed', ms: 1 });
    expect(failed.profile).toMatchObject({ streak: 0, best: 1, played: 3 });
    expect(failed.delta).toBeLessThan(0);
  });

  it('rejects unknown puzzles', () => {
    expect(() => service.result('u', { id: 'nope', outcome: 'solved', ms: 1 })).toThrow('does not exist');
  });

  it('picks distinct puzzles inside a band for checkpoints', () => {
    const picked = service.pick(['fork', 'pin'], { min: 500, max: 700 }, 10);
    expect(picked.map((p) => p.id).sort()).toEqual(['a', 'b', 'c', 'd', 'p']);
    expect(service.pick(['fork'], { min: 400, max: 900 }, 2)).toHaveLength(2);
  });

  it('counts puzzles finished since a time', () => {
    service.result('u', { id: 'a', outcome: 'failed', ms: 1 });
    now = 5_000;
    service.result('u', { id: 'b', outcome: 'solved', ms: 1 });
    expect(service.finishedSince('u', 2_000)).toBe(1);
    expect(service.finishedSince('u', 0)).toBe(2);
  });
});

describe('learn.puzzles procedures', () => {
  let t: TestContext;

  beforeEach(async () => {
    t = await createTestContext();
  });

  afterEach(() => t.close());

  it('serves a library puzzle near 600 and updates the overview', async () => {
    const alice = t.signIn('1', 'alice');
    const { puzzle: next, profile } = await alice.api.learn.puzzles.next({ theme: 'mateIn1' });
    expect(profile.level).toBe(600);
    expect(next).not.toBeNull();
    expect(next!.themes).toContain('mateIn1');
    expect(Math.abs(next!.rating - 600)).toBeLessThanOrEqual(400);
    expect(next!.rated).toBe(true);
    const res = await alice.api.learn.puzzles.result({ id: next!.id, outcome: 'solved', ms: 4000 });
    expect(res.delta).toBeGreaterThan(0);
    expect((await alice.api.learn.overview()).practice.puzzleLevel).toBe(600 + res.delta);
  });

  it('needs a signed-in user', async () => {
    await expect(t.anon.learn.puzzles.next({ theme: 'mix' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

describe('the committed library', () => {
  it('stays under budget and every solution replays', () => {
    const size = fs.statSync(LIBRARY_URL).size;
    expect(size).toBeLessThan(2 * 1024 * 1024);
    const puzzles = readLibraryFile();
    expect(puzzles.length).toBeGreaterThan(10_000);
    expect(puzzles.length).toBeLessThanOrEqual(24_000);
    expect(new Set(puzzles.map((p) => p.id)).size).toBe(puzzles.length);
    const themes = new Set<string>(LIBRARY_THEMES);
    for (const p of puzzles) {
      expect(p.rating >= 400 && p.rating < 2400, p.id).toBe(true);
      expect(
        p.themes.every((t) => themes.has(t)),
        p.id,
      ).toBe(true);
      expect(p.moves.length % 2, p.id).toBe(0);
      const chess = new Chess(p.fen);
      for (const uci of p.moves) chess.move(uciToMove(uci));
    }
  }, 60_000);
});

describe('placement check', () => {
  it('picks one puzzle per checkpoint plus a mate in 2, all different', () => {
    const groups = placementGroups();
    expect(groups.map((g) => g.themes.join('+'))).toEqual([
      'hangingPiece',
      'mateIn1+backRankMate',
      'fork',
      'pin+skewer+discoveredAttack',
      'opening',
      'mateIn2',
    ]);
    expect(groups[4]!.max).toBe(900);
    // A library where one puzzle fits two groups: it is used once.
    const both = puzzle('both', 600, ['hangingPiece', 'fork']);
    const library = [both, puzzle('f2', 610, ['fork']), puzzle('m1', 500, ['mateIn1']), puzzle('pin', 700, ['pin'])];
    const index = new PuzzleIndex(library);
    const pick = (themes: readonly string[], band: { min: number; max: number }) =>
      themes.flatMap((t) => index.range(t, band.min, band.max)).filter((p, i, a) => a.indexOf(p) === i);
    expect(pickPlacement(pick, () => 0).map((p) => p.id)).toEqual(['both', 'm1', 'f2', 'pin']);
  });

  it('serves six puzzles from the real library', async () => {
    const t = await createTestContext();
    const set = await t.signIn('1').api.learn.puzzles.placement();
    t.close();
    expect(set).toHaveLength(6);
    expect(new Set(set.map((p) => p.id)).size).toBe(6);
    expect(set.every((p) => p.rating >= 400 && p.rating <= 1000)).toBe(true);
  });
});

describe('placement threshold on the server', () => {
  it('counts 4 of 6 as not passed and 5 as passed, which moves the recommendation to Advanced', async () => {
    const t = await createTestContext();
    const bo = t.signIn('2', 'bo');
    const four = await bo.api.learn.placement({ solved: 4 });
    expect(four.passed).toBe(false);
    expect(four.overview).toMatchObject({ home: 'school', advanced: { placementPassed: false } });
    expect((await bo.api.learn.overview()).advanced.placementPassed).toBe(false);
    expect((await bo.api.learn.placement({ solved: 5 })).overview).toMatchObject({ home: 'advanced', advanced: { placementPassed: true } });
    t.close();
  });
});
