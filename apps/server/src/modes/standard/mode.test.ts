import { describe, expect, it } from 'vitest';
import type { Actor, ModeContext } from '../../sessions/types';
import { standardMode as mode, type StandardState } from './mode';

const ctx: ModeContext = { now: 1_000, random: () => 0 };
const white: Actor = { userId: 'w', seatIds: ['white'] };
const black: Actor = { userId: 'b', seatIds: ['black'] };

function fresh(initialFen?: string): StandardState {
  const state = mode.init({ timeControl: null, color: 'white' }, ['white', 'black'], ctx);
  return initialFen ? { ...state, initialFen } : state;
}

/** Plays moves alternately starting with the side to move. */
function play(state: StandardState, ucis: string[]): StandardState {
  let s = state;
  for (const uci of ucis) {
    const actor = mode.view(s, null).turn === 'white' ? white : black;
    s = mode.apply(s, actor, { type: 'move', uci, ply: s.moves.length }, ctx).state;
  }
  return s;
}

describe('standard mode rules', () => {
  it('draws on time when the side that is left cannot mate, and wins otherwise', () => {
    const state = fresh('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    expect(mode.result(mode.onFlag(state, 'white', ctx).state)).toEqual({ kind: 'draw', winners: [], reason: 'timeout' });
    expect(mode.result(mode.onFlag(state, 'black', ctx).state)).toEqual({ kind: 'win', winners: ['white'], reason: 'timeout' });
  });

  it.each([
    ['stalemate', 'k7/8/8/8/8/8/1Q6/7K w - - 0 1', ['b2b6']],
    ['insufficient', '4k3/8/8/8/8/8/3p4/4K3 w - - 0 1', ['e1d2']],
    ['threefold', undefined, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']],
  ] as const)('ends automatically by %s', (reason, fen, moves) => {
    const end = play(fresh(fen), [...moves]);
    expect(mode.result(end)).toEqual({ kind: 'draw', winners: [], reason });
    expect(mode.runningClocks(end)).toEqual([]);
  });

  it('records promotions in UCI with SAN alongside', () => {
    const end = play(fresh('8/4P1k1/8/8/8/8/8/4K3 w - - 0 1'), ['e7e8q']);
    expect(mode.view(end, null).moves).toEqual([{ uci: 'e7e8q', san: 'e8=Q' }]);
  });

  it('keeps working on a state loaded back from JSON', () => {
    const stored: StandardState = JSON.parse(JSON.stringify(play(fresh(), ['e2e4', 'e7e5'])));
    const next = play(stored, ['g1f3']);
    expect(mode.view(next, black).legalMoves).toContain('b8c6');
    expect(mode.view(next, white).legalMoves).toEqual([]);
  });

  it('never serves a board that a sibling state moved on', () => {
    const afterE4 = play(fresh(), ['e2e4']);
    const offered = mode.apply(afterE4, white, { type: 'draw', action: 'offer' }, ctx).state;
    // Both share one board; moving from the offer state must not leak into the earlier state.
    const afterE5 = play(offered, ['e7e5']);
    expect(mode.view(afterE4, null).fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(mode.view(afterE4, black).legalMoves).toContain('e7e5');
    expect(mode.view(offered, black).legalMoves).toContain('e7e5');
    const branch = play(afterE4, ['c7c5']);
    expect(branch.sans).toEqual(['e4', 'c5']);
    expect(mode.view(afterE5, white).legalMoves).toContain('g1f3');
  });

  it('aborts an abandoned game that barely started and forfeits one in progress', () => {
    expect(mode.result(mode.onAbandon(play(fresh(), ['e2e4']), 'black', ctx).state)).toMatchObject({ kind: 'aborted' });
    expect(mode.result(mode.onAbandon(play(fresh(), ['e2e4', 'e7e5']), 'white', ctx).state)).toEqual({
      kind: 'win',
      winners: ['black'],
      reason: 'abandoned',
    });
  });

  it('places the challenger by color choice, with random colors from the context', () => {
    expect(mode.placePlayers?.({ timeControl: null, color: 'black' }, 2, ctx)).toEqual(['black', 'white']);
    expect(mode.placePlayers?.({ timeControl: null, color: 'random' }, 2, { now: 0, random: () => 0.7 })).toEqual(['black', 'white']);
    expect(mode.placePlayers?.({ timeControl: null, color: 'random' }, 2, { now: 0, random: () => 0.2 })).toEqual(['white', 'black']);
  });
});
