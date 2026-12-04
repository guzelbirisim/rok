import { pieceMoves } from '@rok/rules';
import { type Lesson, type LessonStep, SCHOOL } from '@rok/shared';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { LESSONS } from './content';

const SQUARE = /^[a-h][1-8]$/;

function play(chess: Chess, uci: string) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci.slice(4) } : {}) });
}

/** Fewest moves that land on every target, in any order (breadth-first over square and collected set). */
function fewestJumps(step: Extract<LessonStep, { kind: 'collect' }>): number {
  const all = (1 << step.targets.length) - 1;
  const key = (sq: string, mask: number) => `${sq}:${mask}`;
  let frontier = [{ sq: step.from, mask: 0 }];
  const seen = new Set([key(step.from, 0)]);
  for (let depth = 1; depth <= 20; depth++) {
    const next: typeof frontier = [];
    for (const { sq, mask } of frontier) {
      for (const to of pieceMoves(step.piece, sq, step.blocked)) {
        const i = step.targets.indexOf(to);
        const m = i >= 0 ? mask | (1 << i) : mask;
        if (m === all) return depth;
        if (!seen.has(key(to, m))) {
          seen.add(key(to, m));
          next.push({ sq: to, mask: m });
        }
      }
    }
    frontier = next;
  }
  return Number.POSITIVE_INFINITY;
}

function texts(step: LessonStep): string[] {
  switch (step.kind) {
    case 'explain':
    case 'collect':
      return [step.text];
    case 'move':
      return [step.text, step.hint, step.done, ...Object.values(step.wrong ?? {})];
    case 'choose':
      return [step.text, ...step.options.flatMap((o) => [o.text, o.why])];
  }
}

const catalog = SCHOOL.flatMap((u) => u.lessons.filter((l) => !l.checkpoint).map((l) => ({ unit: u.id, ...l })));

describe('school lessons', () => {
  it('has one lesson for every taught catalog entry, with matching unit, title, summary, steps and minutes', () => {
    expect(LESSONS).toHaveLength(31);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const entry of catalog) {
      const lesson = LESSONS.find((l) => l.id === `${entry.unit}/${entry.id}`);
      expect(lesson, entry.id).toBeDefined();
      expect({
        unit: lesson?.unit,
        title: lesson?.title,
        summary: lesson?.summary,
        steps: lesson?.steps.length,
        minutes: lesson?.minutes,
      }).toEqual({
        unit: entry.unit,
        title: entry.title,
        summary: entry.summary,
        steps: entry.steps,
        minutes: entry.minutes,
      });
    }
  });

  it('every checkpoint in the catalog has 6 puzzle steps', () => {
    const checkpoints = SCHOOL.flatMap((u) => u.lessons.filter((l) => l.checkpoint));
    expect(checkpoints).toHaveLength(5);
    for (const c of checkpoints) expect(c.steps).toBe(6);
  });

  it('keeps lessons short and the copy plain', () => {
    for (const lesson of LESSONS) {
      expect(lesson.steps.length, lesson.id).toBeGreaterThanOrEqual(3);
      expect(lesson.steps.length, lesson.id).toBeLessThanOrEqual(5);
      expect(lesson.minutes, lesson.id).toBeLessThanOrEqual(5);
      for (const text of lesson.steps.flatMap(texts)) {
        expect(text, lesson.id).not.toMatch(/[\u2013\u2014]/);
        expect(text.length, `${lesson.id}: ${text}`).toBeLessThanOrEqual(240);
      }
    }
  });

  describe.each(LESSONS.map((l) => [l.id, l] as [string, Lesson]))('%s', (_id, lesson) => {
    it.each(lesson.steps.map((s, i) => [i + 1, s] as [number, LessonStep]))('step %i is valid', (_n, step) => {
      const marks = 'marks' in step ? step.marks : undefined;
      const marked = [
        ...(marks?.circles ?? []),
        ...(marks?.good ?? []),
        ...(marks?.bad ?? []),
        ...(marks?.arrows ?? []).flatMap((a) => [a.from, a.to]),
      ];
      for (const sq of marked) expect(sq).toMatch(SQUARE);

      switch (step.kind) {
        case 'explain':
          expect(() => new Chess(step.fen)).not.toThrow();
          break;
        case 'choose':
          if (step.fen) expect(() => new Chess(step.fen)).not.toThrow();
          expect(step.options.filter((o) => o.correct)).toHaveLength(1);
          expect(step.options.length).toBeGreaterThanOrEqual(2);
          break;
        case 'collect': {
          for (const sq of [step.from, ...step.targets, ...(step.blocked ?? [])]) expect(sq).toMatch(SQUARE);
          expect(step.targets).not.toContain(step.from);
          for (const t of step.targets) expect(step.blocked ?? []).not.toContain(t);
          expect(fewestJumps(step)).toBe(step.par);
          break;
        }
        case 'move': {
          const chess = new Chess(step.fen);
          if (step.setup) expect(() => play(chess, step.setup ?? ''), step.setup).not.toThrow();
          expect(step.line.length).toBeGreaterThan(0);
          for (const uci of step.line) expect(() => play(chess, uci), uci).not.toThrow();
          if (step.accept === 'any-mate') {
            expect(step.line).toHaveLength(1);
            expect(chess.isCheckmate()).toBe(true);
          }
          for (const uci of Object.keys(step.wrong ?? {})) {
            expect(uci).not.toBe(step.line[0]);
            expect(() => play(new Chess(step.fen), uci), uci).not.toThrow();
          }
          break;
        }
      }
    });
  });
});
