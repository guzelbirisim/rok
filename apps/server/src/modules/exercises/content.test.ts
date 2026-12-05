import fs from 'node:fs';
import { see } from '@rok/rules';
import type { LessonStep } from '@rok/shared';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { i18nFor } from '../../i18n';
import { GAME_NOTES } from './content/notes';
import { PIECES } from './content/pieces';
import { STRUCTURES } from './content/structures';
import { parseGame, splitPgn } from './pgn';
import { loadExerciseContent } from './service';
import { countingItem } from './text';

const CLASSICS = new URL('./content/classics.pgn', import.meta.url);

function checkSteps(steps: readonly LessonStep[]) {
  for (const step of steps) {
    if (step.kind === 'collect') throw new Error('Exercises use no collect steps');
    if (step.fen) expect(() => new Chess(step.fen), step.fen).not.toThrow();
    if (step.kind === 'choose') expect(step.options.filter((o) => o.correct)).toHaveLength(1);
    if (step.kind === 'move') {
      const board = new Chess(step.fen);
      for (const uci of step.line)
        expect(() => board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }), `${step.fen} ${uci}`).not.toThrow();
    }
  }
}

describe('hand-written content', () => {
  it('has five structure levels with legal positions and lines', () => {
    expect(STRUCTURES.map((s) => s.level)).toEqual([1, 2, 3, 4, 5]);
    for (const s of STRUCTURES) {
      expect(() => new Chess(s.fen)).not.toThrow();
      expect(() => new Chess(s.play.fen)).not.toThrow();
      expect(s.wants.white.length).toBeGreaterThan(0);
      expect(s.wants.black.length).toBeGreaterThan(0);
      checkSteps(s.steps);
    }
  });

  it('has five pieces levels of six legal positions', () => {
    expect(PIECES.map((p) => p.level)).toEqual([1, 2, 3, 4, 5]);
    for (const p of PIECES) {
      expect(p.steps).toHaveLength(6);
      checkSteps(p.steps);
    }
  });

  it('replays every classic game legally, with notes on real plies', () => {
    const games = splitPgn(fs.readFileSync(CLASSICS, 'utf8')).map(parseGame);
    expect(games.length).toBeGreaterThanOrEqual(15);
    for (const g of games) {
      expect(Number(g.headers.Date?.slice(0, 4))).toBeLessThan(1950);
      expect(['white', 'black']).toContain(g.headers.Side);
      for (const ply of Object.keys(g.notes)) expect(Number(ply)).toBeLessThan(g.moves.length);
    }
    const opera = games.find((g) => g.headers.Hero === 'Morphy' && g.headers.Date?.startsWith('1858'));
    expect(opera?.moves.length).toBe(33);
    expect(opera?.moves[12]).toBe('Qb3');
  });
});

describe('generated data files', () => {
  const content = loadExerciseContent();

  it('stores legal games with candidate moves for every guess', () => {
    expect(content.games.length).toBeGreaterThanOrEqual(50);
    for (const g of content.games) {
      const board = new Chess();
      const fens = g.moves.map((san) => {
        const fen = board.fen();
        board.move(san);
        return fen;
      });
      for (const p of g.guess) {
        const at = new Chess(fens[p.ply]);
        expect(() => at.move({ from: p.played.slice(0, 2), to: p.played.slice(2, 4), promotion: p.played[4] })).not.toThrow();
        expect(p.top.length).toBeGreaterThan(0);
      }
      if (g.source === 'lichess') expect(g.title).toMatch(/^Lichess (rapid|classical) game, \d{4} · \d+ vs \d+$/);
      for (const note of Object.values(g.notes)) expect(GAME_NOTES, 'notes.ts lists every note, for translation').toContain(note);
    }
    for (const level of [1, 2, 3, 4, 5]) expect(content.games.some((g) => g.level === level && g.guess.length >= 5)).toBe(true);
  });

  it('counting answers agree with see, except pinned-piece positions', () => {
    for (const level of [1, 2, 3, 4, 5]) expect(content.counting.filter((c) => c.level === level).length).toBeGreaterThanOrEqual(10);
    for (const c of content.counting) {
      expect(c.attackers.length).toBeGreaterThanOrEqual(2);
      expect(c.defenders.length).toBeGreaterThanOrEqual(1);
      const item = countingItem(c, i18nFor('en'));
      expect(item.options.filter((o) => o.correct)).toHaveLength(1);
      expect(item.options.find((o) => o.correct)?.text.startsWith('Yes')).toBe(c.safe);
      expect(c.verdict === 'pinned').toBe(c.pinned !== null);
      if (c.pinned) expect(new Chess(c.fen).get(c.pinned as never)).toBeTruthy();
      else {
        const value = see(c.fen, c.uci);
        expect(c.safe).toBe(value >= 0);
        expect(c.verdict).toBe(value > 0 ? 'wins' : value === 0 ? 'even' : 'loses');
      }
    }
  });

  it('threat options hold at least one threat and one distractor, all legal for the opponent', () => {
    for (const level of [1, 2, 3, 4, 5]) expect(content.threats.filter((t) => t.level === level).length).toBeGreaterThanOrEqual(10);
    for (const t of content.threats) {
      expect(t.options).toHaveLength(4);
      expect(t.options.some((o) => o.threat)).toBe(true);
      expect(t.options.some((o) => !o.threat)).toBe(true);
      const parts = t.fen.split(' ');
      parts[1] = parts[1] === 'w' ? 'b' : 'w';
      parts[3] = '-';
      const board = new Chess(parts.join(' '));
      for (const o of t.options)
        expect(board.moves({ verbose: true }).some((m) => m.from + m.to + (m.promotion ?? '') === o.uci)).toBe(true);
    }
  });
});
