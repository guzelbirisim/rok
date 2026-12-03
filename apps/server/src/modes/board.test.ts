import type { SessionResult } from '@chessdc/shared';
import { describe, expect, it } from 'vitest';
import type { ModeContext, RecordContext } from '../sessions/types';
import { createBoards, drawAfter } from './board';
import { type StandardState, standardMode } from './standard/mode';

const ctx: ModeContext = { now: 1_000, random: () => 0 };
const white = { userId: 'w', seatIds: ['white'] };
const black = { userId: 'b', seatIds: ['black'] };

function played(): StandardState {
  let s = standardMode.init({ timeControl: null, color: 'white' }, ['white', 'black'], ctx);
  s = standardMode.apply(s, white, { type: 'move', uci: 'e2e4', ply: 0 }, ctx).state;
  return standardMode.apply(s, black, { type: 'move', uci: 'e7e5', ply: 1 }, ctx).state;
}

const recordCtx = (result: SessionResult): RecordContext<{ timeControl: null; color: 'white' }> => ({
  sessionId: 's1',
  config: { timeControl: null, color: 'white' },
  seats: [],
  result,
  guildId: null,
  startedAt: 0,
  endedAt: 1,
});

describe('shared board lifecycle', () => {
  it('records the session result, not the board, when a session is adjudicated', () => {
    const state = played();
    const forfeit = standardMode.records?.(state, recordCtx({ kind: 'win', winners: ['black'], reason: 'forfeit' }));
    expect(forfeit?.[0]).toMatchObject({ result: '0-1', termination: 'abandoned', moves: ['e2e4', 'e7e5'] });
    const double = standardMode.records?.(state, recordCtx({ kind: 'draw', winners: [], reason: 'double_forfeit' }));
    expect(double?.[0]).toMatchObject({ result: '1/2-1/2', termination: 'unknown' });
    expect(standardMode.records?.(state, recordCtx({ kind: 'aborted', winners: [], reason: 'aborted' }))).toEqual([]);
  });

  it('keeps a state derived before a move on its own position', () => {
    const boards = createBoards<StandardState>();
    const start = played();
    const offered = boards.derive(start, { drawOffer: { by: 'white', id: 1 } });
    boards.play(start, 'g1f3', 2_000);
    // `offered` shared the board that the move advanced; it must still see its own position.
    expect(boards.boardOf(offered).moves()).toContain('Nf3');
    expect(boards.boardOf(offered).history()).toEqual(['e4', 'e5']);
  });

  it('turns a second offer into agreement and requires the current offer id to answer', () => {
    const offered = drawAfter({ drawOffer: null, drawOffers: 0 }, 'white', { action: 'offer' }, 'twice');
    expect(offered).toEqual({ drawOffer: { by: 'white', id: 1 }, drawOffers: 1 });
    if (offered === 'agreed') throw new Error('unexpected');
    expect(drawAfter(offered, 'black', { action: 'offer' }, 'twice')).toBe('agreed');
    expect(() => drawAfter(offered, 'black', { action: 'accept' }, 'twice')).toThrow('That draw offer has changed');
    expect(drawAfter(offered, 'black', { action: 'accept', offerId: 1 }, 'twice')).toBe('agreed');
  });
});
