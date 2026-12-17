import { START_FEN } from '@rok/rules';
import type { GameRecord } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { stepForKey } from '@/boards/moveKeys';
import { inEnglish } from '@/lib/i18n/testing';
import { buildReplay, endingTerm, gamePgn, pgnFileName, replayKeyAction, stepSpeed } from './replay';

const game: GameRecord = {
  id: 'g1',
  mode: 'standard',
  origin: 'computer',
  white: { kind: 'user', user: { id: 'a', name: 'Alice B', avatarUrl: '' } },
  black: { kind: 'ai', level: 3 },
  timeControl: { initialMs: 300_000, incrementMs: 2000 },
  initialFen: START_FEN,
  moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'],
  moveTimes: null,
  result: '1-0',
  termination: 'checkmate',
  source: null,
  sessionId: null,
  guildId: null,
  createdAt: Date.UTC(2026, 11, 3, 12),
  endedAt: Date.UTC(2026, 11, 3, 12, 5),
};

describe('buildReplay', () => {
  it('has one frame per move plus the start', () => {
    const r = buildReplay(game);
    expect(r.frames).toHaveLength(8);
    expect(r.frames[0]).toEqual({ fen: START_FEN, lastMove: null });
    expect(r.frames[7]?.lastMove).toEqual({ from: 'h5', to: 'f7' });
    expect(r.sans.at(-1)).toBe('Qxf7#');
    expect(r).toMatchObject({ blackFirst: false, firstMoveNumber: 1 });
  });

  it('numbers games that start with Black to move', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 7';
    expect(buildReplay({ initialFen: fen, moves: ['e7e5'] })).toMatchObject({ blackFirst: true, firstMoveNumber: 7, sans: ['e5'] });
  });
});

describe('gamePgn', () => {
  it('writes headers and moves', () => {
    const pgn = gamePgn(game, 'https://chess.example/games/g1');
    expect(pgn).toContain('[White "Alice B"]');
    expect(pgn).toContain('[Black "Computer (level 3)"]');
    expect(pgn).toContain('[Date "2026.12.03"]');
    expect(pgn).toContain('[TimeControl "300+2"]');
    expect(pgn).toContain('[Site "https://chess.example/games/g1"]');
    expect(pgn).toContain('4. Qxf7# 1-0');
  });

  it('points imports at their source and marks unfinished games', () => {
    const pgn = gamePgn(
      { ...game, result: null, termination: 'aborted', source: { site: 'chess.com', url: 'https://www.chess.com/game/live/1' } },
      'x',
    );
    expect(pgn).toContain('[Site "https://www.chess.com/game/live/1"]');
    expect(pgn).toContain('[Result "*"]');
    expect(pgn).toContain('[Termination "Unterminated"]');
  });

  it('names the download after the players', () => {
    expect(pgnFileName(game)).toBe('alice-b-vs-computer-level-3-2026-12-03.pgn');
  });
});

describe('stepForKey', () => {
  it('steps and jumps within bounds', () => {
    expect(stepForKey('ArrowLeft', -1, 6)).toBe(-1);
    expect(stepForKey('ArrowRight', 6, 6)).toBe(6);
    expect(stepForKey('ArrowRight', 2, 6)).toBe(3);
    expect(stepForKey('Home', 4, 6)).toBe(-1);
    expect(stepForKey('End', 0, 6)).toBe(6);
    expect(stepForKey('a', 0, 6)).toBeNull();
  });
});

describe('replayKeyAction', () => {
  const idle = { interactive: false, typing: false, modified: false, handled: false, dialog: false };

  it('maps keys to replay actions', () => {
    expect(replayKeyAction(' ', 3, 6, idle)).toEqual({ kind: 'toggle' });
    expect(replayKeyAction('F', 3, 6, idle)).toEqual({ kind: 'flip' });
    expect(replayKeyAction('ArrowLeft', 3, 6, idle)).toEqual({ kind: 'go', index: 2 });
    expect(replayKeyAction('x', 3, 6, idle)).toBeNull();
    expect(replayKeyAction('+', 3, 6, idle)).toEqual({ kind: 'speed', step: 1 });
    expect(replayKeyAction('-', 3, 6, idle)).toEqual({ kind: 'speed', step: -1 });
  });

  it('steps the speed and stays at the ends', () => {
    expect(stepSpeed(1, 1)).toBe(2);
    expect(stepSpeed(4, 1)).toBe(4);
    expect(stepSpeed(1, -1)).toBe(0.5);
    expect(stepSpeed(0.5, -1)).toBe(0.5);
  });

  it('lets a focused button handle Space itself', () => {
    expect(replayKeyAction(' ', 3, 6, { ...idle, interactive: true })).toBeNull();
    // Arrows still step: they don't activate buttons.
    expect(replayKeyAction('ArrowRight', 3, 6, { ...idle, interactive: true })).toEqual({ kind: 'go', index: 4 });
  });

  it('ignores typing, shortcuts with modifiers and handled events', () => {
    expect(replayKeyAction('f', 3, 6, { ...idle, typing: true })).toBeNull();
    expect(replayKeyAction('ArrowLeft', 3, 6, { ...idle, modified: true })).toBeNull();
    expect(replayKeyAction(' ', 3, 6, { ...idle, handled: true })).toBeNull();
  });

  it('leaves the replay alone while a dialog has focus', () => {
    expect(replayKeyAction('ArrowLeft', 3, 6, { ...idle, dialog: true })).toBeNull();
    expect(replayKeyAction(' ', 3, 6, { ...idle, dialog: true })).toBeNull();
  });
});

describe('endingTerm', () => {
  it('names the glossary term for how a game ended', () => {
    expect(endingTerm({ result: '1-0', termination: 'checkmate' })?.id).toBe('checkmate');
    expect(inEnglish(endingTerm({ result: '1-0', termination: 'checkmate' })!.word)).toBe('checkmate');
    expect(endingTerm({ result: '0-1', termination: 'timeout' })?.id).toBe('flag');
    expect(inEnglish(endingTerm({ result: '0-1', termination: 'timeout' })!.word)).toBe('running out of time');
    expect(endingTerm({ result: '1/2-1/2', termination: 'timeout' })?.id).toBe('draw');
    expect(inEnglish(endingTerm({ result: '1/2-1/2', termination: 'timeout' })!.word)).toBe('a draw');
    expect(endingTerm({ result: '1/2-1/2', termination: 'threefold' })?.id).toBe('draw');
    expect(endingTerm({ result: null, termination: 'aborted' })?.id).toBe('abort');
    expect(endingTerm({ result: '1-0', termination: 'unknown' })).toBeNull();
  });
});
