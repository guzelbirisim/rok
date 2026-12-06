import { describe, expect, it } from 'vitest';
import { AI_LEVELS, ALL_MOVES, aiLevel, levelSearch, pickMove } from './levels';
import type { EngineLine, EngineScore } from './uci';

const line = (multipv: number, move: string, score: EngineScore): EngineLine => ({ depth: 3, multipv, score, pv: [move], nodes: null });

describe('AI_LEVELS', () => {
  it('covers levels 1-9 with valid engine settings', () => {
    expect(AI_LEVELS.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const l of AI_LEVELS) {
      expect(l.skill).toBeGreaterThanOrEqual(0);
      expect(l.skill).toBeLessThanOrEqual(20);
      expect(l.depth).toBeGreaterThan(0);
      expect(l.movetime).toBeGreaterThan(0);
      expect(l.multipv).toBeGreaterThanOrEqual(1);
      // Stockfish ignores a MultiPV above its maximum and would keep the previous search's value.
      expect(l.multipv).toBeLessThanOrEqual(ALL_MOVES);
    }
  });

  it('never gets weaker from one level to the next', () => {
    for (let i = 1; i < AI_LEVELS.length; i++) {
      const [prev, cur] = [AI_LEVELS[i - 1]!, AI_LEVELS[i]!];
      expect(cur.depth).toBeGreaterThanOrEqual(prev.depth);
      expect(cur.skill).toBeGreaterThanOrEqual(prev.skill);
      if (cur.depth === prev.depth && cur.skill === prev.skill) expect(cur.temperature).toBeLessThan(prev.temperature);
    }
  });

  it('lets the beginner levels pick any legal move, blunders included', () => {
    // 218 is the most legal moves any chess position has.
    for (const n of [1, 2, 3]) expect(aiLevel(n).multipv).toBeGreaterThanOrEqual(218);
  });

  it('falls back to level 1 for unknown levels', () => {
    expect(aiLevel(99).level).toBe(1);
  });

  it('turns a level into search settings', () => {
    expect(levelSearch(aiLevel(3), 'fen', ['e2e4'])).toEqual({
      fen: 'fen',
      moves: ['e2e4'],
      skill: 0,
      depth: 1,
      movetime: 500,
      multipv: ALL_MOVES,
    });
  });
});

describe('pickMove', () => {
  const lines = [line(1, 'e2e4', { cp: 50 }), line(2, 'd2d4', { cp: 40 }), line(3, 'g2g4', { cp: -300 })];

  function tally(bestmove: string | null, n = 1000): Map<string, number> {
    const picks = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const m = pickMove({ bestmove, lines }, aiLevel(1), () => i / n)!;
      picks.set(m, (picks.get(m) ?? 0) + 1);
    }
    return picks;
  }

  it("plays Stockfish's skill-limited choice on levels without candidates", () => {
    // With Skill Level < 20 the bestmove can differ from the top info line.
    expect(pickMove({ bestmove: 'd2d4', lines }, { ...aiLevel(5), multipv: 1 }, () => 0.999)).toBe('d2d4');
    expect(pickMove({ bestmove: null, lines: [] }, aiLevel(8))).toBeNull();
  });

  it('picks weighted among candidates on low levels', () => {
    const picks = tally('e2e4');
    expect(picks.get('e2e4')!).toBeGreaterThan(picks.get('d2d4')!);
    expect(picks.get('d2d4')!).toBeGreaterThan(picks.get('g2g4')!);
    expect(picks.get('g2g4')!).toBeGreaterThan(0);
  });

  it("favors Stockfish's own pick, even outside the candidate lines", () => {
    expect(tally('d2d4').get('d2d4')!).toBeGreaterThan(tally('e2e4').get('d2d4')!);
    expect(tally('h2h3').get('h2h3')!).toBeGreaterThan(250);
  });

  it('almost never skips a forced mate', () => {
    const mating = [line(1, 'd1h5', { mate: 1 }), line(2, 'e2e4', { cp: 900 })];
    expect(pickMove({ bestmove: 'd1h5', lines: mating }, aiLevel(1), () => 0.999)).toBe('d1h5');
  });

  it('prefers the slowest loss when getting mated', () => {
    const losing = [line(1, 'a2a3', { mate: -5 }), line(2, 'h2h3', { mate: -1 })];
    expect(pickMove({ bestmove: null, lines: losing }, { ...aiLevel(1), temperature: 1 }, () => 0.5)).toBe('a2a3');
  });
});
