import { i18n } from '@lingui/core';
import type { MiniBoardState, WatchGame } from '@rok/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { cachedCompiler, compileSource } from '@/lib/i18n/compile';
import { bottomColor, gridFit, MIN_GRID_BOARD, MINI_ROWS_PX, railFit, resultBadge, sideName, sortGames, yourTurnOn } from './watchGames';

// sideName and resultBadge render with the app's i18n, as they do while the page renders.
beforeAll(() => {
  i18n.setMessagesCompiler(cachedCompiler(compileSource));
  i18n.loadAndActivate({ locale: 'en', messages: {} });
});

const user = (id: string) => ({ id, name: `n${id}`, avatarUrl: null });

function classic(id: string, white: string | null, black: string | null, createdAt: number, inRoom = false): WatchGame {
  return {
    id,
    mode: 'standard',
    config: { timeControl: null, color: 'white' },
    status: 'active',
    seats: [
      { id: 'white', team: 'white', label: 'White', clock: 'white', user: white ? user(white) : null },
      { id: 'black', team: 'black', label: 'Black', clock: 'black', user: black ? user(black) : null },
    ],
    clocks: null,
    serverNow: 0,
    boards: [board('white')],
    four: null,
    result: null,
    tournamentId: null,
    inRoom,
    createdAt,
    startedAt: createdAt,
  } as WatchGame;
}

function board(turn: 'white' | 'black'): MiniBoardState {
  return {
    fen: '8/8/8/8/8/8/8/8 w - - 0 1',
    lastMove: null,
    turn,
    check: false,
    sides: { white: { seats: ['white'], clock: null }, black: { seats: ['black'], clock: null } },
  };
}

describe('sortGames', () => {
  it('puts your games first, then games with people in the room, newest last', () => {
    const games = [
      classic('stranger', 'x', 'y', 1),
      classic('room-new', 'a', 'x', 30, true),
      classic('mine', 'x', 'me', 50),
      classic('room-old', 'b', 'c', 20, true),
    ];
    expect(sortGames(games, 'me').map((g) => g.id)).toEqual(['mine', 'room-old', 'room-new', 'stranger']);
  });
});

describe('gridFit', () => {
  it('picks the columns that give the biggest boards', () => {
    // 4 games in a wide, short box: one row of four.
    expect(gridFit(4, 1200, 400, 12)).toEqual({ cols: 4, size: 291 });
    // The same in a tall phone box: two by two.
    expect(gridFit(4, 360, 700, 12).cols).toBe(2);
  });

  it('fits 12 boards on a phone without going under the smallest size', () => {
    const fit = gridFit(12, 352, 560, 12);
    expect(fit.size).toBeGreaterThanOrEqual(MIN_GRID_BOARD);
    const rows = Math.ceil(12 / fit.cols);
    expect(rows * (fit.size + MINI_ROWS_PX) + (rows - 1) * 12).toBeLessThanOrEqual(560);
  });

  it('keeps boards readable and lets the grid scroll when there are too many', () => {
    const fit = gridFit(40, 352, 300, 12);
    expect(fit.size).toBeGreaterThanOrEqual(MIN_GRID_BOARD);
    expect(fit.cols).toBe(3);
  });
});

describe('railFit', () => {
  it('shows as many games as fit, bigger boards on a tie', () => {
    expect(railFit(4, 300, 400, 10)).toEqual({ shown: 4, cols: 2, size: 145 });
    expect(railFit(1, 300, 400, 10)).toEqual({ shown: 1, cols: 1, size: 300 });
  });

  it('shows nothing when not even one fits', () => {
    expect(railFit(3, 300, 80, 10).shown).toBe(0);
    expect(railFit(3, 60, 800, 10).shown).toBe(0);
  });
});

describe('players and turns', () => {
  const game = classic('g', 'a', 'me', 1);
  it('names the side, with You for the viewer and labels for empty seats', () => {
    expect(sideName(game, { seats: ['white'], clock: null }, 'me')).toBe('na');
    expect(sideName(game, { seats: ['black'], clock: null }, 'me')).toBe('You');
    expect(sideName(classic('h', null, 'b', 1), { seats: ['white'], clock: null }, 'me')).toBe('White');
    expect(sideName(game, { seats: [], clock: null, label: 'Computer' }, 'me')).toBe('Computer');
  });

  it('draws your games from your side and knows when it is your move', () => {
    expect(bottomColor(game, board('white'), 'me')).toBe('black');
    expect(bottomColor(game, board('white'), 'other')).toBe('white');
    expect(yourTurnOn(game, board('black'), 'me')).toBe(true);
    expect(yourTurnOn(game, board('white'), 'me')).toBe(false);
  });

  it('says how a finished game ended', () => {
    expect(resultBadge({ kind: 'win', winners: ['white'], reason: 'checkmate' })).toBe('1-0');
    expect(resultBadge({ kind: 'win', winners: ['black'], reason: 'resign' })).toBe('0-1');
    expect(resultBadge({ kind: 'draw', winners: [], reason: 'agreement' })).toBe('½-½');
    expect(resultBadge({ kind: 'win', winners: ['team1'], reason: 'timeout' })).toBe('Over');
    expect(resultBadge({ kind: 'aborted', winners: [], reason: 'aborted' })).toBeNull();
    expect(resultBadge(null)).toBeNull();
  });
});
