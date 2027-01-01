import type { BughouseReplay, Pocket } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { decideBughousePremove, dropPremoveSquares } from './dropPremove';
import { bughouseFrames, parsePockets } from './replayFrames';
import { soloPlayer, tableSolo } from './solo';
import { boardEndOutcome, otherBoardNote } from './teamEnding';

const none = { p: [], n: [], b: [], r: [], q: [] };
const pocket = (counts: Partial<Pocket>): Pocket => ({ p: 0, n: 0, b: 0, r: 0, q: 0, ...counts });
const label = (team: string) => (team === 'team1' ? 'Team lime' : 'Team pink');

describe('team endings', () => {
  const mate = { winner: 'team2' as const, board: 'a' as const, reason: 'checkmate' as const };

  it('marks the deciding board by how it ended and the other one with the team result', () => {
    // Team 2 is Black on board A and White on board B.
    expect(boardEndOutcome(mate, 'a')).toEqual({ result: '0-1', termination: 'checkmate' });
    expect(boardEndOutcome(mate, 'b')).toEqual({ result: '1-0', termination: 'other-board' });
    expect(boardEndOutcome(null, 'a')).toBeNull();
    expect(boardEndOutcome({ winner: null, board: null, reason: 'aborted' }, 'b')).toBeNull();
    expect(boardEndOutcome({ winner: null, board: null, reason: 'timeout' }, 'b')).toEqual({
      result: '1/2-1/2',
      termination: 'other-board',
    });
  });

  it('tells the other board why the match is over, and names the winning team', () => {
    expect(otherBoardNote(mate, 'a', label)).toBeNull();
    expect(otherBoardNote(mate, 'b', label)?.values).toEqual({ team: 'Team pink' });
    expect(otherBoardNote(mate, 'b', label)?.message).toBe('Checkmate on the other board. {team} wins.');
    expect(otherBoardNote({ ...mate, reason: 'timeout' }, 'b', label)?.message).toBe('Time ran out on the other board. {team} wins.');
    expect(otherBoardNote(null, 'b', label)).toBeNull();
  });
});

describe('bughouse premoves', () => {
  it('offers empty squares for pieces in the pocket, pawns never on the first or last row', () => {
    const squares = dropPremoveSquares('4k3/8/8/8/8/8/8/4K3 w - - 0 1', pocket({ p: 1, n: 1 }));
    expect(squares.n).toHaveLength(62);
    expect(squares.p).toHaveLength(48);
    expect(squares.p).not.toContain('a1');
    expect(squares.n).not.toContain('e1');
    expect(squares.q).toEqual([]);
  });

  it('waits for the turn, then plays the move or drop if it is legal and drops it if not', () => {
    const knight = { from: 'f3', to: 'f3', drop: 'n' as const };
    const legal = { moves: ['e2e4'], drops: { ...none, n: ['f3'] } };
    expect(decideBughousePremove('black', 'white', legal, knight)).toEqual({ kind: 'wait' });
    expect(decideBughousePremove('white', 'white', legal, knight)).toEqual({ kind: 'play', move: knight });
    expect(decideBughousePremove('white', 'white', { moves: ['e2e4'], drops: { ...none, n: ['g3'] } }, knight)).toEqual({ kind: 'drop' });
    expect(decideBughousePremove('white', 'white', legal, { from: 'e2', to: 'e4' })).toEqual({
      kind: 'play',
      move: { from: 'e2', to: 'e4' },
    });
    expect(decideBughousePremove('white', 'white', legal, { from: 'd2', to: 'd4' })).toEqual({ kind: 'drop' });
    // Stuck with nothing to play yet: keep waiting for a piece from the partner.
    expect(decideBughousePremove('white', 'white', { moves: [], drops: none }, knight)).toEqual({ kind: 'wait' });
  });
});

describe('2v1', () => {
  const user = (id: string) => ({ id, name: id, avatarUrl: '' });

  it('finds the player sitting in two seats', () => {
    const seats = [
      { user: user('a'), team: 'team1' },
      { user: user('b'), team: 'team2' },
      { user: user('c'), team: 'team2' },
      { user: user('a'), team: 'team1' },
    ];
    expect(soloPlayer({ seats })).toEqual({ user: user('a'), team: 'team1' });
    expect(soloPlayer({ seats: seats.slice(0, 3) })).toBeNull();
  });

  it('tells a three-player table who will play alone', () => {
    const seats = [
      { user: user('a'), team: 'team1' },
      { user: user('b'), team: 'team2' },
      { user: user('c'), team: 'team2' },
      { user: null, team: 'team1' },
    ];
    expect(tableSolo(seats)).toEqual({ user: user('a'), team: 'team1' });
    expect(tableSolo(seats.map((s, i) => (i === 2 ? { ...s, user: null } : s)))).toBeNull();
  });
});

describe('bughouse replay frames', () => {
  it('reads pockets', () => {
    expect(parsePockets('PPnq')).toEqual({ white: pocket({ p: 2 }), black: pocket({ n: 1, q: 1 }) });
  });

  it('rebuilds both boards, pockets and every clock from the stored moves', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const replay: BughouseReplay = {
      version: 1,
      start: { timeControl: { initialMs: 60_000, incrementMs: 1_000 }, fen: start },
      moves: [
        { by: 'a-white', at: 2_000, move: { board: 'a', uci: 'e2e4', san: 'e4', fen: 'A1 b', pockets: { a: '', b: '' } } },
        { by: 'b-white', at: 3_000, move: { board: 'b', uci: 'd2d4', san: 'd4', fen: 'B1 b', pockets: { a: '', b: '' } } },
        { by: 'b-black', at: 7_000, move: { board: 'b', uci: 'N@f6', san: 'N@f6', fen: 'B2 w', pockets: { a: 'n', b: '' } } },
      ],
    };
    const frames = bughouseFrames(replay);
    expect(frames).toHaveLength(4);
    expect(frames[0]?.clocks['a-white']).toBe(60_000);
    expect(frames[1]).toMatchObject({ moved: 'a', boards: { a: { fen: 'A1 b', lastMove: { from: 'e2', to: 'e4' } }, b: { fen: start } } });
    // a-white used 2 s and got 1 s back; b-white has been thinking for 2 s.
    expect(frames[1]?.clocks).toEqual({ 'a-white': 59_000, 'a-black': 60_000, 'b-white': 58_000, 'b-black': 60_000 });
    expect(frames[3]?.boards.b.lastMove).toEqual({ from: 'f6', to: 'f6' });
    expect(frames[3]?.boards.a.pockets.black).toEqual(pocket({ n: 1 }));
    // At 7 s: b-black thought 4 s (+1 s), a-black has been on move for 5 s.
    expect(frames[3]?.clocks).toEqual({ 'a-white': 59_000, 'a-black': 55_000, 'b-white': 58_000, 'b-black': 57_000 });
  });
});
