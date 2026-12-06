import { parsePgn } from '@rok/rules';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  agreedDraw,
  type ComputerGame,
  clockTimes,
  continueAfterEnd,
  DEFAULT_SETTINGS,
  flagged,
  gamePgn,
  loadGame,
  loadSettings,
  markSaved,
  newGame,
  outcomeOf,
  resigned,
  storeGame,
  storeSettings,
  takebackMoves,
  withMove,
} from './game';

const base = (color: ComputerGame['color'], moves: string[]): ComputerGame => ({
  ...newGame({ level: 3, color, hints: true, takebacks: true, clock: 'none' }, 0),
  moves,
  moveTimes: moves.map(() => 1000),
});

describe('newGame', () => {
  it('picks a random color when asked', () => {
    const settings = { level: 1, color: 'random', hints: false, takebacks: false, clock: 'none' } as const;
    expect(newGame(settings, 0, () => 0.2).color).toBe('white');
    expect(newGame(settings, 0, () => 0.7).color).toBe('black');
  });
});

describe('withMove', () => {
  it('ends the game on checkmate and keeps move times', () => {
    let g = base('black', ['f2f3', 'e7e5', 'g2g4']);
    expect(g.end).toBeNull();
    g = withMove(g, 'd8h4', 2500);
    expect(g.end).toEqual({ result: '0-1', termination: 'checkmate' });
    expect(g.moveTimes).toEqual([1000, 1000, 1000, 2500]);
    expect(outcomeOf(g)).toBe('win');
  });
});

describe('takebackMoves', () => {
  it('undoes the player move and the computer reply', () => {
    expect(takebackMoves(base('white', ['e2e4', 'e7e5']))).toEqual([]);
    expect(takebackMoves(base('white', ['e2e4', 'e7e5', 'g1f3', 'b8c6']))).toEqual(['e2e4', 'e7e5']);
  });

  it('undoes only the player move while the computer is thinking', () => {
    expect(takebackMoves(base('white', ['e2e4', 'e7e5', 'g1f3']))).toEqual(['e2e4', 'e7e5']);
  });

  it('never removes the computer opening move when playing Black', () => {
    expect(takebackMoves(base('black', ['e2e4']))).toBeNull();
    expect(takebackMoves(base('black', ['e2e4', 'e7e5', 'g1f3']))).toEqual(['e2e4']);
  });

  it('has nothing to take back at the start', () => {
    expect(takebackMoves(base('white', []))).toBeNull();
  });
});

describe('resigned', () => {
  it('gives the game to the computer', () => {
    const g = resigned(base('white', ['e2e4']));
    expect(g.end).toEqual({ result: '0-1', termination: 'resign' });
    expect(outcomeOf(g)).toBe('loss');
  });
});

describe('gamePgn', () => {
  it('round-trips moves, names and result', () => {
    const g = withMove(base('black', ['f2f3', 'e7e5', 'g2g4']), 'd8h4', 100);
    const parsed = parsePgn(gamePgn(g, 'Ada', 'Computer (level 3)'));
    expect(parsed.moves).toEqual(g.moves);
    expect(parsed.result).toBe('0-1');
    expect(parsed.headers).toMatchObject({ White: 'Computer (level 3)', Black: 'Ada' });
  });

  it('keeps a resignation result even when the board is undecided', () => {
    expect(parsePgn(gamePgn(resigned(base('white', ['e2e4'])), 'Ada', 'Computer')).result).toBe('0-1');
  });
});

describe('local storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  function memoryStorage(): Storage {
    const data = new Map<string, string>();
    return {
      get length() {
        return data.size;
      },
      clear: () => data.clear(),
      getItem: (k) => data.get(k) ?? null,
      key: (i) => [...data.keys()][i] ?? null,
      removeItem: (k) => void data.delete(k),
      setItem: (k, v) => void data.set(k, v),
    };
  }

  it('keeps working when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.stubGlobal('window', { localStorage: { getItem: blocked, setItem: blocked, removeItem: blocked } });
    const game = base('white', ['e2e4']);
    expect(() => storeGame(game)).not.toThrow();
    expect(() => storeGame(null)).not.toThrow();
    expect(() => storeSettings(DEFAULT_SETTINGS)).not.toThrow();
    expect(loadGame()).toBeNull();
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('records the saved id on the stored game with the same id only', () => {
    vi.stubGlobal('window', { localStorage: memoryStorage() });
    const game = { ...base('white', ['e2e4']), id: 'game-one' };
    storeGame(game);
    markSaved('game-other', 'server-2');
    expect(loadGame()?.savedId).toBeNull();
    markSaved('game-one', 'server-1');
    expect(loadGame()).toEqual({ ...game, savedId: 'server-1' });
  });
});

describe('clocks', () => {
  const timed = (moves: string[], moveTimes: number[]): ComputerGame => ({
    ...newGame({ level: 3, color: 'white', hints: true, takebacks: true, clock: '5+3' }, 0),
    moves,
    moveTimes,
  });

  it('is untimed without a clock, including games saved before clocks', () => {
    expect(clockTimes(base('white', ['e2e4']))).toBeNull();
    const { clock: _, ...old } = base('white', ['e2e4']);
    expect(clockTimes(old)).toBeNull();
  });

  it('spends each move time and adds the increment', () => {
    expect(clockTimes(timed([], []))).toEqual({ white: 300_000, black: 300_000 });
    expect(clockTimes(timed(['e2e4', 'e7e5', 'g1f3'], [10_000, 500, 4000]))).toEqual({ white: 292_000, black: 302_500 });
  });

  it('gives the time back on a takeback, since it comes from the move times', () => {
    const g = timed(['e2e4', 'e7e5', 'g1f3', 'b8c6'], [10_000, 500, 4000, 500]);
    const moves = takebackMoves(g)!;
    expect(clockTimes({ ...g, moveTimes: g.moveTimes.slice(0, moves.length) })).toEqual({ white: 293_000, black: 302_500 });
  });

  it('loses on time while the other side still has pieces to mate with', () => {
    expect(flagged(timed(['e2e4'], [1000]), 'black').end).toEqual({ result: '1-0', termination: 'timeout' });
    expect(outcomeOf(flagged(timed([], []), 'white'))).toBe('loss');
  });
});

describe('agreedDraw', () => {
  it('ends the game as a draw by agreement', () => {
    const g = agreedDraw(base('white', ['e2e4', 'e7e5']));
    expect(g.end).toEqual({ result: '1/2-1/2', termination: 'agreement' });
    expect(outcomeOf(g)).toBe('draw');
  });
});

describe('continueAfterEnd', () => {
  it('continues a game the computer mated as a new unsaved game', () => {
    const lost = { ...withMove(base('white', ['f2f3', 'e7e5', 'g2g4']), 'd8h4', 900), savedId: 'srv-1', takebacksUsed: 1 };
    expect(lost.end?.termination).toBe('checkmate');
    const next = continueAfterEnd(lost, 'new-id');
    expect(next).toMatchObject({
      id: 'new-id',
      moves: ['f2f3', 'e7e5'],
      moveTimes: [1000, 1000],
      end: null,
      savedId: null,
      takebacksUsed: 2,
    });
    expect(next).toMatchObject({ color: 'white', level: 3, startedAt: lost.startedAt });
    expect(lost).toMatchObject({ savedId: 'srv-1', moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] });
  });

  it('has nothing to continue when the player made no move', () => {
    expect(continueAfterEnd(resigned(base('black', ['e2e4'])))).toBeNull();
    expect(continueAfterEnd(resigned(base('white', [])))).toBeNull();
  });

  it('restores the clocks to before the player flagged', () => {
    const timed = { ...base('white', ['e2e4', 'e7e5', 'g1f3', 'b8c6']), clock: { initialMs: 60_000, incrementMs: 0 } };
    timed.moveTimes = [10_000, 1000, 49_000, 1000];
    const out = flagged(timed, 'white');
    expect(clockTimes(out)).toEqual({ white: 1000, black: 58_000 });
    const next = continueAfterEnd(out, 'n')!;
    expect(next.end).toBeNull();
    expect(clockTimes(next)).toEqual({ white: 50_000, black: 59_000 });
  });

  it('continues after a draw', () => {
    const next = continueAfterEnd(agreedDraw(base('black', ['e2e4', 'e7e5', 'g1f3'])), 'n');
    expect(next).toMatchObject({ moves: ['e2e4'], end: null });
  });
});
