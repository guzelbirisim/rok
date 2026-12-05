import type { MessageDescriptor } from '@lingui/core';
import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { fromGameText, statusText } from './copy';
import { gradeAnswer, hintSquare, puzzlePrompt, solverSide } from './puzzle';

// Black plays h6, then White forks with Nc7+ and wins the rook.
const FORK = { fen: 'r3k3/7p/8/3N4/8/8/8/4K3 b - - 0 1', moves: ['h7h6', 'd5c7', 'e8d7', 'c7a8'], themes: ['fork'] };
// Two rooks, two mates: Rh8# is the stored answer, Rc8# mates too.
const MATE = { fen: 'k7/6p1/1K6/8/8/8/8/2R4R b - - 0 1', moves: ['g7g6', 'h1h8'], themes: ['mateIn1'] };

describe('puzzle grading', () => {
  it('solves as the side to move after the setup move', () => {
    expect(solverSide(FORK)).toBe('white');
    expect(inEnglish(puzzlePrompt(FORK))).toBe('White to move. Win something.');
    expect(inEnglish(puzzlePrompt(MATE))).toBe('White to move. Mate in 1.');
  });

  it('takes the stored line move by move', () => {
    expect(gradeAnswer(FORK, ['h7h6'], 'd5c7')).toBe('right');
    expect(gradeAnswer(FORK, ['h7h6'], 'd5f6')).toBe('wrong');
    expect(gradeAnswer(FORK, ['h7h6', 'd5c7', 'e8d7'], 'c7a8')).toBe('solved');
  });

  it('accepts any mate, like Lichess', () => {
    expect(gradeAnswer(MATE, ['g7g6'], 'h1h8')).toBe('solved');
    expect(gradeAnswer(MATE, ['g7g6'], 'c1c8')).toBe('solved');
    expect(gradeAnswer(MATE, ['g7g6'], 'h1h5')).toBe('wrong');
  });

  it('hints at the piece to move', () => {
    expect(hintSquare(FORK, ['h7h6'])).toBe('d5');
    expect(hintSquare(FORK, ['h7h6', 'd5c7', 'e8d7'])).toBe('c7');
  });
});

describe('puzzle copy', () => {
  it('reports the level change', () => {
    expect(inEnglish(statusText('solved', false, 12))).toBe('Solved! Nice one. Level +12.');
    expect(inEnglish(statusText('solved', true, 0))).toBe('Solved with a hint. Half points.');
    expect(inEnglish(statusText('failed', false, -8))).toBe('Not this time. Watch the solution. Level -8.');
  });

  it('names the game a puzzle came from', () => {
    const tuesday = new Date(2026, 11, 1, 12).getTime();
    const friday = new Date(2026, 11, 4, 12).getTime();
    const fromGame = { gameId: 'g', opponent: 'mira', playedAt: tuesday };
    const text = (d: MessageDescriptor | null) => (d ? inEnglish(d) : '');
    expect(text(fromGameText({ themes: ['fork'], fromGame }, friday, 'en'))).toBe(
      'You missed a fork like this against mira on Tuesday. This puzzle is from that game.',
    );
    expect(text(fromGameText({ themes: ['pin'], fromGame }, tuesday + 3_600_000, 'en'))).toContain('a pin like this against mira today');
    expect(text(fromGameText({ themes: ['fork'], fromGame }, friday + 10 * 86_400_000, 'en'))).toContain('on Dec 1');
  });
});
