import fs from 'node:fs';
import { moveToUci, uciToMove } from '@rok/rules';
import { type Lesson, OPENING_COURSE_IDS } from '@rok/shared';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { COURSES } from './content/courses';
import { TRAPS, trapsForLevel } from './content/traps';
import { courses, resolveCourse } from './courses';
import { epdOf, LINES_FILE, linesFileSchema, loadBook, loadPopular, POPULAR_FILE, parseOpeningsTsv, popularFileSchema } from './lines';

describe('opening courses', () => {
  it('has one course per catalog id', () => {
    expect(COURSES.map((c) => c.id).sort()).toEqual([...OPENING_COURSE_IDS].sort());
  });

  it.each(COURSES.map((c) => [c.id, c] as const))('%s: legal moves, 6 to 12 own moves, one note per own move naming it', (_, source) => {
    const course = resolveCourse(source);
    expect(course.ownPlies.length).toBeGreaterThanOrEqual(6);
    expect(course.ownPlies.length).toBeLessThanOrEqual(12);
    for (const step of course.steps.filter((s) => s.own)) {
      // The note marks the move ("[[Bc4]]") or its square ("[[c4]]", as on the canvas).
      const marks = [`[[${step.san.replace(/[+#]$/, '')}]]`, `[[${step.uci.slice(2, 4)}]]`];
      expect(
        marks.some((m) => step.note?.includes(m)),
        `${source.id} ${step.san}`,
      ).toBe(true);
      expect(step.note).not.toMatch(/\u2014/);
    }
    expect(course.steps[source.startPlies - 1]).toBeDefined();
  });

  it('rejects a note count that does not match', () => {
    const source = COURSES[0];
    if (!source) throw new Error('no course');
    expect(() => resolveCourse({ ...source, notes: source.notes.slice(1) })).toThrow(/note/);
    expect(() => resolveCourse({ ...source, moves: `${source.moves} Ke2 Ke7 Kxe8` })).toThrow();
  });

  it('starts every course on a named line', () => {
    const book = loadBook();
    for (const course of courses().values()) {
      const start = course.steps.slice(0, course.source.startPlies);
      expect(book.inBook(start.map((s) => s.uci)), course.source.id).toBe(true);
      const after = course.steps[course.source.startPlies]?.epd;
      expect(after && book.name(after), course.source.id).toBeTruthy();
    }
  });
});

describe('opening data files', () => {
  it('parses the opening list by column name', () => {
    const rows = parseOpeningsTsv('eco\tname\tpgn\r\nC50\tItalian Game\t1. e4 e5 2. Nf3 Nc6 3. Bc4\nA00\tAmar Opening\t1. Nh3\n');
    expect(rows).toEqual([
      { eco: 'C50', name: 'Italian Game', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4' },
      { eco: 'A00', name: 'Amar Opening', pgn: '1. Nh3' },
    ]);
    expect(() => parseOpeningsTsv('eco\tpgn\nA00\t1. Nh3')).toThrow(/name/);
  });

  it('commits valid, legal, small files', () => {
    const lines = linesFileSchema.parse(JSON.parse(fs.readFileSync(LINES_FILE, 'utf8')));
    expect(lines.lines.length).toBeGreaterThan(3000);
    const popular = popularFileSchema.parse(JSON.parse(fs.readFileSync(POPULAR_FILE, 'utf8')));
    expect(popular.games).toBeGreaterThan(10_000);
    for (const [epd, { moves }] of Object.entries(popular.positions)) {
      const chess = new Chess(`${epd} 0 1`);
      for (const [uci] of moves) expect(() => new Chess(chess.fen()).move(uciToMove(uci))).not.toThrow();
    }
    expect(fs.statSync(LINES_FILE).size + fs.statSync(POPULAR_FILE).size).toBeLessThan(800_000);
  });

  it('knows the Italian and the popular moves before 3.Bc4', () => {
    const italian = courses().get('italian');
    const before = italian?.steps[4];
    expect(before?.san).toBe('Bc4');
    const sample = loadPopular().positions[before?.epd ?? ''];
    expect(sample?.moves.map(([uci]) => uci)).toEqual(expect.arrayContaining(['f1c4', 'f1b5', 'd2d4']));
    const after = new Chess(before?.fen);
    after.move('Bc4');
    expect(loadBook().name(epdOf(after.fen()))?.name).toBe('Italian Game');
  });
});

/** Replays a lesson `move` step: the player's and the scripted moves alternate from `fen`. */
function playLine(fen: string, line: readonly string[]): Chess {
  const chess = new Chess(fen);
  for (const uci of line) chess.move(uciToMove(uci));
  return chess;
}

describe('opening traps', () => {
  it('has ten traps, two per level, with unique ids', () => {
    expect(TRAPS).toHaveLength(10);
    expect(new Set(TRAPS.map((t) => t.id)).size).toBe(10);
    for (let level = 1; level <= 5; level++) expect(trapsForLevel(level)).toHaveLength(2);
  });

  it.each(TRAPS.map((t) => [t.title, t] as const))('%s: every position and line is legal', (_, trap: Lesson) => {
    expect(trap.steps.some((s) => s.kind === 'move')).toBe(true);
    for (const step of trap.steps) {
      if (step.kind === 'collect') throw new Error('traps use real positions');
      if (step.fen) expect(() => new Chess(step.fen)).not.toThrow();
      expect(step.text).not.toMatch(/\u2014/);
      if (step.kind === 'choose') expect(step.options.filter((o) => o.correct)).toHaveLength(1);
      if (step.kind !== 'move') continue;
      const end = playLine(step.fen, step.line);
      // A line that ends in mate says so, and a mate promised in the text is on the board.
      expect(end.isCheckmate(), step.done).toBe(step.done.includes('#'));
      if (step.accept === 'any-mate') expect(playLine(step.fen, step.line.slice(0, 1)).isCheckmate()).toBe(true);
      const turns: { fen: string; answer: string }[] = [];
      const board = new Chess(step.fen);
      step.line.forEach((uci, ply) => {
        if (ply % 2 === 0) turns.push({ fen: board.fen(), answer: uci });
        board.move(uciToMove(uci));
      });
      const legalAt = (fen: string, uci: string) => new Chess(fen).moves({ verbose: true }).some((m) => moveToUci(m) === uci);
      for (const wrong of Object.keys(step.wrong ?? {}))
        expect(
          turns.some((t) => t.answer !== wrong && legalAt(t.fen, wrong)),
          wrong,
        ).toBe(true);
      // Another capture of the same piece looks just as right, so it needs its own explanation.
      for (const { fen, answer } of turns) {
        const move = new Chess(fen).move(uciToMove(answer));
        if (!move.captured) continue;
        const others = new Chess(fen)
          .moves({ verbose: true })
          .filter((m) => m.to === move.to && m.captured && moveToUci(m) !== answer && !m.san.endsWith('#'));
        for (const other of others) expect(step.wrong?.[moveToUci(other)], `${answer}: explain ${other.san}`).toBeDefined();
      }
      const first = new Chess(step.fen).moves({ verbose: true }).map(moveToUci);
      expect(first).toContain(step.line[0]);
    }
  });
});
