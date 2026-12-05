import { i18n } from '@lingui/core';
import type { SimulBoardView } from '@rok/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { cachedCompiler, compileSource } from '@/lib/i18n/compile';
import { boardBadge, boardOutcomeFor, firstBoard, hostPremoveStep, nextWaitingBoard } from './simulNav';

// boardBadge renders with the app's i18n, as it does while the page renders.
beforeAll(() => {
  i18n.setMessagesCompiler(cachedCompiler(compileSource));
  i18n.loadAndActivate({ locale: 'en', messages: {} });
});

type Bits = Pick<SimulBoardView, 'seat' | 'outcome' | 'turn' | 'hostColor'>;
const on = (seat: string, turn: 'white' | 'black', hostColor: 'white' | 'black' = 'white'): Bits => ({
  seat,
  turn,
  hostColor,
  outcome: null,
});
const over = (seat: string): Bits => ({ seat, turn: 'white', hostColor: 'white', outcome: { result: '1-0', termination: 'resign' } });

describe('nextWaitingBoard', () => {
  it('goes round from the current board to the next one waiting for the host', () => {
    const boards = [on('b1', 'white'), on('b2', 'black'), on('b3', 'black', 'black'), over('b4')];
    expect(nextWaitingBoard(boards, 'b1')).toBe('b3');
    expect(nextWaitingBoard(boards, 'b3')).toBe('b1');
    expect(nextWaitingBoard(boards, 'b2')).toBe('b3');
  });

  it('is null when no other board waits, and starts from the first board without a current one', () => {
    expect(nextWaitingBoard([on('b1', 'white'), on('b2', 'black'), over('b3')], 'b1')).toBeNull();
    expect(nextWaitingBoard([on('b1', 'black'), on('b2', 'white')], null)).toBe('b2');
  });
});

describe('firstBoard', () => {
  it("opens a friend's own board, else the first board waiting for the host, else the first still on", () => {
    const boards = [over('b1'), on('b2', 'black'), on('b3', 'white')] as SimulBoardView[];
    expect(firstBoard({ boards, yourBoard: 'b2' })).toBe('b2');
    expect(firstBoard({ boards, yourBoard: null })).toBe('b3');
    expect(firstBoard({ boards: [over('b1'), on('b2', 'black')] as SimulBoardView[], yourBoard: null })).toBe('b2');
    expect(firstBoard({ boards: [over('b1')] as SimulBoardView[], yourBoard: null })).toBe('b1');
  });
});

describe('board results', () => {
  it('reads a board from the host or the friend side', () => {
    const hostBlackWins = { hostColor: 'black' as const, outcome: { result: '0-1' as const, termination: 'checkmate' as const } };
    expect(boardOutcomeFor(hostBlackWins, true)).toBe('win');
    expect(boardOutcomeFor(hostBlackWins, false)).toBe('loss');
    expect(boardOutcomeFor({ hostColor: 'white', outcome: { result: '1/2-1/2', termination: 'agreement' } }, false)).toBe('draw');
    expect(boardOutcomeFor({ hostColor: 'white', outcome: { result: null, termination: 'aborted' } }, true)).toBe('off');
    expect(boardOutcomeFor({ hostColor: 'white', outcome: null }, true)).toBeNull();
    expect(boardBadge({ result: '1/2-1/2', termination: 'agreement' })).toBe('½-½');
    expect(boardBadge({ result: null, termination: 'aborted' })).toBe('Off');
    expect(boardBadge(null)).toBeNull();
  });
});

describe('hostPremoveStep', () => {
  // The host plays White. After 1. e4 it's the friend's move; after 1... e5 it's the host's.
  const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  type Board = Parameters<typeof hostPremoveStep>[0];
  const board = (fen: string, plies: number, legalMoves: string[] = [], outcome: Board['outcome'] = null): Board => ({
    fen,
    hostColor: 'white',
    moves: Array.from({ length: plies }, () => ({ uci: 'a2a3', san: 'a3' }) as Board['moves'][number]),
    outcome,
    legalMoves,
  });
  const nf3 = { from: 'g1', to: 'f3', after: 1 };

  it('waits for the friend, then plays the premove on that board', () => {
    expect(hostPremoveStep(board(AFTER_E4, 1), nf3)).toEqual({ kind: 'wait' });
    expect(hostPremoveStep(board(AFTER_E5, 2, ['g1f3', 'd2d4']), nf3)).toEqual({ kind: 'play', move: { from: 'g1', to: 'f3' } });
  });

  it("waits while the host's own move is still unconfirmed, even though the server shows their turn", () => {
    // Queued right after playing 1. e4 (shown at once), before the server had it.
    const queuedOnPending = { from: 'g1', to: 'f3', after: 1 };
    expect(hostPremoveStep(board('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 0, ['g1f3']), queuedOnPending)).toEqual({
      kind: 'wait',
    });
  });

  it('drops a premove that is illegal after the reply, or on a board that ended', () => {
    expect(hostPremoveStep(board(AFTER_E5, 2, ['d2d4']), { from: 'e4', to: 'e5', after: 1 })).toEqual({ kind: 'drop' });
    expect(hostPremoveStep(board(AFTER_E5, 2, []), nf3)).toEqual({ kind: 'drop' });
    expect(hostPremoveStep(board(AFTER_E4, 1, [], { result: '0-1', termination: 'resign' }), nf3)).toEqual({ kind: 'drop' });
  });
});
