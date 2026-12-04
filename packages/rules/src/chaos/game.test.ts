import { describe, expect, it } from 'vitest';
import { createConfig } from './config';
import { viewFor } from './fog';
import { type ChaosGame, drawGame, findMove, inCheck, newGame, play, resign } from './game';
import { BOARD_8 } from './geometry';
import { decodeBoard, encodeBoard } from './position';
import { deserialize, fromFen, serialize, toFen } from './serialize';
import { duelGame, movesOf, playIds } from './testing';

const sans = (game: ChaosGame) => game.history.map((h) => h.san);

describe('outcomes', () => {
  it('checkmate', () => {
    const game = playIds(duelGame(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(game.outcome).toEqual({ winner: 'black', reason: 'checkmate' });
    expect(sans(game)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(viewFor(game, 'white').moves).toEqual([]);
  });

  it('stalemate is a draw', () => {
    const game = playIds(fromFen('k7/8/8/1Q6/8/8/8/7K w - - 0 1'), ['b5b6']);
    expect(game.outcome).toEqual({ winner: null, reason: 'stalemate' });
  });

  it('King of the Hill: reaching the center wins', () => {
    const game = playIds(fromFen('8/8/8/8/8/4K3/8/k7 w - - 0 1', { variant: 'koth' }), ['e3d4']);
    expect(game.outcome).toEqual({ winner: 'white', reason: 'hill' });
  });

  it('Three-check: the third check wins', () => {
    const game = playIds(fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 1+3 0 1', { variant: 'threeCheck' }), ['a1a8']);
    expect(game.outcome).toEqual({ winner: 'white', reason: 'threeChecks' });
    expect(sans(game)).toEqual(['Ra8+']);
  });

  it('Atomic: blowing up the king wins, and kings never capture', () => {
    const start = fromFen('4k3/4p3/8/8/8/8/3n4/4K1R1 w - - 0 1', { variant: 'atomic' });
    expect(movesOf(start, 'e1')).not.toContain('e1d2');
    const game = playIds(start, ['g1g7', 'e8f8', 'g7e7']);
    expect(game.outcome).toEqual({ winner: 'white', reason: 'explosion' });
  });

  it('Antichess: captures are forced and losing every piece wins', () => {
    const start = fromFen('8/8/8/8/8/8/1p6/2R5 b - - 0 1', { variant: 'antichess' });
    expect(movesOf(start)).toEqual(['b2c1b', 'b2c1k', 'b2c1n', 'b2c1q', 'b2c1r']);
    expect(inCheck(start)).toBe(false);
    const game = playIds(start, ['b2c1q']);
    expect(game.outcome).toEqual({ winner: 'white', reason: 'allLost' });
  });

  it('Horde: taking every pawn wins for Black', () => {
    const game = playIds(fromFen('8/8/8/8/8/8/3P4/4k3 b - - 0 1', { variant: 'horde' }), ['e1d2']);
    expect(game.outcome).toEqual({ winner: 'black', reason: 'hordeCaptured' });
  });

  it('threefold repetition, fifty moves and bare kings are draws', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    expect(playIds(duelGame(), [...shuffle, ...shuffle]).outcome).toEqual({ winner: null, reason: 'repetition' });
    expect(playIds(fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 99 80'), ['a1a2']).outcome).toEqual({ winner: null, reason: 'fiftyMoves' });
    expect(playIds(fromFen('4k3/8/8/8/8/8/3q4/4K3 w - - 0 1'), ['e1d2']).outcome).toEqual({ winner: null, reason: 'bareKings' });
  });

  it('resigning and agreeing a draw end a duel', () => {
    expect(resign(duelGame(), 'white', 'timeout').outcome).toEqual({ winner: 'black', reason: 'timeout' });
    expect(drawGame(duelGame()).outcome).toEqual({ winner: null, reason: 'agreement' });
    expect(() => play(drawGame(duelGame()), findMove(duelGame(), 'e2e4')!)).toThrow('The game is over.');
  });
});

describe('notation and moves', () => {
  it('disambiguates, castles, promotes and drops', () => {
    const knights = fromFen('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
    expect(sans(playIds(knights, ['b1d2']))).toEqual(['Nbd2']);
    const castles = fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const short = playIds(castles, ['e1h1', 'e8a8']);
    expect(sans(short)).toEqual(['O-O', 'O-O-O']);
    expect(toFen(short).split(' ').slice(0, 3)).toEqual(['2kr3r/8/8/8/8/8/8/R4RK1', 'w', '-']);
    expect(sans(playIds(fromFen('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1'), ['b7b8q']))).toEqual(['b8=Q+']);
    expect(sans(playIds(fromFen('4k3/8/8/8/8/8/8/4K3[N] w - - 0 1', { variant: 'crazyhouse' }), ['N@f6']))).toEqual(['N@f6+']);
  });

  it('plays en passant', () => {
    const game = playIds(duelGame(), ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    expect(sans(game).at(-1)).toBe('exd6');
    expect(toFen(game).split(' ')[0]).toBe('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR');
  });
});

describe('serialization', () => {
  it('round-trips a game with pockets, checks and history, and plays on identically', () => {
    let game = newGame(createConfig({ variant: 'crazyhouse', guests: true, fog: false, draft: false }, { format: 'duel', seed: 4 }));
    game = playIds(game, ['e2e4', 'd7d5', 'e4d5']);
    const copy = deserialize(serialize(game));
    expect(copy).toEqual(game);
    expect(movesOf(copy)).toEqual(movesOf(game));
    const id = movesOf(game)[0]!;
    expect(playIds(copy, [id])).toEqual(playIds(game, [id]));
  });

  it('round-trips FEN', () => {
    for (const [fen, variant] of [
      ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'standard'],
      ['bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w KQkq - 2 9', 'chess960'],
      ['r1k4r/8/8/8/8/8/8/RR2K3 w Bk - 0 1', 'standard'],
      ['4k3/8/8/8/8/8/8/R3K2R w KQ - 2+1 0 1', 'threeCheck'],
      ['2k5/8/8/8/8/8/8/Q~3K3[PNpn] b - - 0 1', 'crazyhouse'],
    ] as const) {
      expect(toFen(fromFen(fen, { variant }))).toBe(fen);
    }
  });

  it('round-trips board text, fog included', () => {
    const cells = decodeBoard(BOARD_8, encodeBoard(BOARD_8, duelGame().position.board));
    cells[20] = 'fog';
    expect(decodeBoard(BOARD_8, encodeBoard(BOARD_8, cells))).toEqual(cells);
  });

  it('rejects text that is not a saved game', () => {
    expect(() => deserialize('{"v":2}')).toThrow('Not a saved Chaos game.');
    expect(() => decodeBoard(BOARD_8, '8/8/8')).toThrow('Bad board text.');
  });
});
