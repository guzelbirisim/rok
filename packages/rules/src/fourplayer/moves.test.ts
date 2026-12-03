import { describe, expect, it } from 'vitest';
import { ARMIES, parseSquare, SQUARES, squareName, startBoard } from './board';
import { type FourGame, isInCheck, newGame } from './game';
import { gameWith, movesOf, playAll } from './testing';

const KINGS = { h1: 'rK', a7: 'bK', g14: 'yK', n8: 'gK' };

function piecesOf(game: FourGame): Record<string, string> {
  const out: Record<string, string> = {};
  game.board.forEach((p, s) => {
    if (p) out[squareName(s)] = `${p.army[0]}${p.type.toUpperCase()}${p.promoted ? '+' : ''}`;
  });
  return out;
}

describe('board', () => {
  it('has 160 squares with the 3x3 corners cut away', () => {
    expect(SQUARES).toHaveLength(160);
    for (const cut of ['a1', 'c3', 'a14', 'c12', 'l1', 'n3', 'l14', 'n12']) expect(parseSquare(cut)).toBeNull();
    for (const ok of ['d1', 'a4', 'k14', 'n11', 'c4', 'l11']) expect(parseSquare(ok)).not.toBeNull();
    expect(parseSquare('o5')).toBeNull();
    expect(parseSquare('d15')).toBeNull();
  });

  it('sets up four armies as chess.com does, queens on each player left of their king', () => {
    const pieces = piecesOf({ ...newGame('ffa'), board: startBoard() });
    expect(Object.keys(pieces)).toHaveLength(64);
    expect([pieces.d1, pieces.e1, pieces.f1, pieces.g1, pieces.h1, pieces.k1]).toEqual(['rR', 'rN', 'rB', 'rQ', 'rK', 'rR']);
    expect([pieces.g14, pieces.h14]).toEqual(['yK', 'yQ']);
    expect([pieces.a7, pieces.a8, pieces.a4, pieces.a11]).toEqual(['bK', 'bQ', 'bR', 'bR']);
    expect([pieces.n8, pieces.n7, pieces.n4, pieces.n11]).toEqual(['gK', 'gQ', 'gR', 'gR']);
    expect([pieces.d2, pieces.k2, pieces.b4, pieces.b11, pieces.d13, pieces.m4]).toEqual(['rP', 'rP', 'bP', 'bP', 'yP', 'gP']);
  });
});

describe('move generation', () => {
  it('gives every army 20 opening moves, pawns walking its own way', () => {
    const game = newGame('ffa');
    for (const army of ARMIES) expect(movesOf(game, army)).toHaveLength(20);
    expect(movesOf(game, 'red')).toEqual(expect.arrayContaining(['h2h3', 'h2h4', 'e1f3']));
    expect(movesOf(game, 'blue')).toEqual(expect.arrayContaining(['b4c4', 'b4d4', 'a5c6']));
    expect(movesOf(game, 'yellow')).toEqual(expect.arrayContaining(['e13e12', 'e13e11', 'e14d12']));
    expect(movesOf(game, 'green')).toEqual(expect.arrayContaining(['m5l5', 'm5k5', 'n10l11']));
  });

  it('keeps knights and sliders off the cut-away corners', () => {
    const knight = gameWith({ ...KINGS, d4: 'rN' });
    expect(movesOf(knight).filter((m) => m.startsWith('d4'))).toEqual(['d4b5', 'd4c6', 'd4e2', 'd4e6', 'd4f3', 'd4f5']);
    const bishop = gameWith({ ...KINGS, d4: 'rB' });
    const bishopMoves = movesOf(bishop).filter((m) => m.startsWith('d4'));
    expect(bishopMoves).toHaveLength(13);
    expect(bishopMoves).toEqual(expect.arrayContaining(['d4a7', 'd4g1', 'd4k11']));
  });

  it('lets pawns take diagonally forward in their own direction', () => {
    const blue = gameWith({ ...KINGS, f6: 'bP', g7: 'rN', g5: 'yN', e7: 'gN' }, { turn: 'blue' });
    expect(movesOf(blue).filter((m) => m.startsWith('f6'))).toEqual(['f6g5', 'f6g6', 'f6g7']);
    const green = gameWith({ ...KINGS, j9: 'gP', i10: 'yN', i8: 'bN' }, { turn: 'green' });
    expect(movesOf(green).filter((m) => m.startsWith('j9'))).toEqual(['j9i10', 'j9i8', 'j9i9']);
  });

  it('promotes to a queen only on the 8th rank in free-for-all', () => {
    const game = gameWith({ ...KINGS, e7: 'rP', g5: 'bP', j8: 'yP', h10: 'gP' });
    expect(movesOf(game, 'red').filter((m) => m.startsWith('e7'))).toEqual(['e7e8q']);
    expect(movesOf(game, 'blue').filter((m) => m.startsWith('g5'))).toEqual(['g5h5q']);
    expect(movesOf(game, 'yellow').filter((m) => m.startsWith('j8'))).toEqual(['j8j7q']);
    expect(movesOf(game, 'green').filter((m) => m.startsWith('h10'))).toEqual(['h10g10q']);
    const after = playAll(game, ['e7e8q']);
    expect(piecesOf(after).e8).toBe('rQ+');
  });

  it('promotes on the 11th rank with a choice of piece in teams', () => {
    const game = gameWith({ ...KINGS, e10: 'rP', f7: 'rP' }, { variant: 'teams' });
    expect(movesOf(game).filter((m) => m.startsWith('e10'))).toEqual(['e10e11b', 'e10e11n', 'e10e11q', 'e10e11r']);
    expect(movesOf(game).filter((m) => m.startsWith('f7'))).toEqual(['f7f8']);
  });

  it('allows en passant on a double step until the stepping army moves again', () => {
    const game = gameWith({ ...KINGS, e2: 'rP', d4: 'bP' });
    const stepped = playAll(game, ['e2e4']);
    expect(movesOf(stepped)).toContain('d4e3');
    const taken = playAll(stepped, ['d4e3']);
    expect(piecesOf(taken).e4).toBeUndefined();
    expect(piecesOf(taken).e3).toBe('bP');
    expect(taken.players.blue.points).toBe(1);
    const later = playAll(stepped, ['a7a6', 'g14g13', 'n8n9', 'h1h2']);
    expect(movesOf(later)).not.toContain('d4e3');
  });

  it('promotes a pawn that takes en passant onto its promotion rank', () => {
    const ffa = playAll(gameWith({ ...KINGS, d7: 'rP', b8: 'bP' }, { turn: 'blue' }), ['b8d8', 'g14g13', 'n8n9']);
    expect(movesOf(ffa).filter((m) => m.startsWith('d7c8'))).toEqual(['d7c8q']);
    const taken = piecesOf(playAll(ffa, ['d7c8q']));
    expect([taken.c8, taken.d8]).toEqual(['rQ+', undefined]);
    const teams = playAll(gameWith({ ...KINGS, d10: 'rP', b11: 'bP' }, { variant: 'teams', turn: 'blue' }), ['b11d11', 'g14g13', 'n8n9']);
    expect(movesOf(teams).filter((m) => m.startsWith('d10c11'))).toEqual(['d10c11b', 'd10c11n', 'd10c11q', 'd10c11r']);
    expect(piecesOf(playAll(teams, ['d10c11n'])).c11).toBe('rN+');
  });

  it('castles both ways for every army, the rook jumping over the king', () => {
    const rooks = { d1: 'rR', k1: 'rR', a4: 'bR', a11: 'bR', d14: 'yR', k14: 'yR', n4: 'gR', n11: 'gR' };
    const game = gameWith({ ...KINGS, ...rooks }, { castling: true });
    expect(movesOf(game, 'red')).toEqual(expect.arrayContaining(['h1j1', 'h1f1']));
    expect(movesOf(game, 'blue')).toEqual(expect.arrayContaining(['a7a5', 'a7a9']));
    expect(movesOf(game, 'yellow')).toEqual(expect.arrayContaining(['g14e14', 'g14i14']));
    expect(movesOf(game, 'green')).toEqual(expect.arrayContaining(['n8n10', 'n8n6']));
    // Order matters: each landing rook must not check the armies still to castle.
    const castled = piecesOf(playAll(game, ['h1j1', 'a7a5', 'g14e14', 'n8n10']));
    expect([castled.j1, castled.i1, castled.k1]).toEqual(['rK', 'rR', undefined]);
    expect([castled.a5, castled.a6, castled.a4]).toEqual(['bK', 'bR', undefined]);
    expect([castled.e14, castled.f14, castled.d14]).toEqual(['yK', 'yR', undefined]);
    expect([castled.n10, castled.n9, castled.n11]).toEqual(['gK', 'gR', undefined]);
  });

  it('refuses castling out of check, across an attacked square, or after the king or rook moved', () => {
    const base = { ...KINGS, d1: 'rR', k1: 'rR' };
    expect(movesOf(gameWith({ ...base, i6: 'bR' }, { castling: true }))).not.toContain('h1j1');
    expect(movesOf(gameWith({ ...base, i6: 'bR' }, { castling: true }))).toContain('h1f1');
    const checked = gameWith({ ...base, h6: 'gR' }, { castling: true });
    expect(movesOf(checked).filter((m) => m === 'h1j1' || m === 'h1f1')).toEqual([]);
    const walked = playAll(gameWith(base, { castling: true }), ['h1h2', 'a7a6', 'g14g13', 'n8n9', 'h2h1', 'a6a7', 'g13g14', 'n9n8']);
    expect(movesOf(walked)).not.toContain('h1j1');
    const rookMoved = playAll(gameWith(base, { castling: true }), ['k1k2', 'a7a6', 'g14g13', 'n8n9', 'k2k1', 'a6a7', 'g13g14', 'n9n8']);
    expect(movesOf(rookMoved)).not.toContain('h1j1');
    expect(movesOf(rookMoved)).toContain('h1f1');
  });

  it('sees check from two armies at once and only lets the king walk out', () => {
    const game = gameWith({ h5: 'rK', e3: 'rQ', a5: 'bR', k8: 'gB', a7: 'bK', g14: 'yK', n8: 'gK' });
    expect(isInCheck(game, 'red')).toBe(true);
    expect(movesOf(game)).toEqual(['h5g6', 'h5h4', 'h5h6', 'h5i4']);
  });

  it('keeps pinned pieces on the pin line', () => {
    const game = gameWith({ ...KINGS, h3: 'rN', h10: 'yR' });
    expect(movesOf(game).filter((m) => m.startsWith('h3'))).toEqual([]);
  });

  it('treats eliminated armies as grey obstacles that neither move nor give check', () => {
    const game = gameWith({ ...KINGS, h8: 'bQ', e5: 'bN' }, { status: { blue: 'out' } });
    expect(isInCheck(game, 'red')).toBe(false);
    expect(movesOf(game, 'blue')).toEqual([]);
    expect(movesOf(game)).toContain('h1h2');
  });

  it('keeps only the king of a resigned army live', () => {
    const game = gameWith({ ...KINGS, a8: 'bQ', d10: 'bR' }, { status: { blue: 'zombie' } });
    expect(movesOf(game, 'blue').every((m) => m.startsWith('a7'))).toBe(true);
    expect(movesOf(game, 'blue').length).toBeGreaterThan(0);
  });

  it('never lets a walking king castle with its grey rooks', () => {
    const pieces = { ...KINGS, d1: 'rR', k1: 'rR' };
    expect(movesOf(gameWith(pieces, { castling: true }))).toEqual(expect.arrayContaining(['h1f1', 'h1j1']));
    const walking = movesOf(gameWith(pieces, { castling: true, status: { red: 'zombie' } }));
    expect(walking).toContain('h1h2');
    expect(walking).not.toContain('h1f1');
    expect(walking).not.toContain('h1j1');
  });

  it('never lets partners take each other or give each other check in teams', () => {
    const pieces = { ...KINGS, d5: 'rR', d7: 'yN' };
    expect(movesOf(gameWith(pieces, { variant: 'teams' })).filter((m) => m.startsWith('d5d'))).toEqual([
      'd5d1',
      'd5d2',
      'd5d3',
      'd5d4',
      'd5d6',
    ]);
    expect(movesOf(gameWith(pieces)).filter((m) => m.startsWith('d5d'))).toContain('d5d7');
    const queen = { ...KINGS, h8: 'yQ' };
    expect(isInCheck(gameWith(queen, { variant: 'teams' }), 'red')).toBe(false);
    expect(isInCheck(gameWith(queen), 'red')).toBe(true);
  });
});
