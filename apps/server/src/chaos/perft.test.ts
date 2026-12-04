import { chaos } from '@rok/rules';
import { makeUci, type Rules as OracleRules, type Role } from 'chessops';
import { perft as oraclePerft } from 'chessops/debug';
import { makeFen, parseFen } from 'chessops/fen';
import { defaultPosition, type Position as OraclePosition, setupPosition } from 'chessops/variant';
import { describe, expect, it } from 'vitest';

// chessops (GPL) is only an oracle here: it checks the Chaos engine move generator, which ships
// to the browser and so can't use it.

const ORACLE_RULES: Record<string, OracleRules> = {
  standard: 'chess',
  chess960: 'chess',
  atomic: 'atomic',
  antichess: 'antichess',
  koth: 'kingofthehill',
  threeCheck: '3check',
  crazyhouse: 'crazyhouse',
  horde: 'horde',
};

const oracleFrom = (variant: chaos.ChaosVariant, fen: string): OraclePosition =>
  setupPosition(ORACLE_RULES[variant]!, parseFen(fen).unwrap()).unwrap();

/** Per-move counts from both engines, keyed by UCI (chessops writes castling as king takes rook). */
function divide(variant: chaos.ChaosVariant, fen: string, depth: number): string[] {
  const game = chaos.fromFen(fen, { variant });
  const r = chaos.rulesOf(game.config);
  const mine = new Map<string, number>();
  for (const move of chaos.legalMovesAt(r, game.position)) {
    mine.set(chaos.moveId(game.config, move), chaos.perftAt(r, chaos.advance(r, game.position, move), depth - 1));
  }
  const pos = oracleFrom(variant, fen);
  const theirs = new Map<string, number>();
  const promotions: Role[] = ['queen', 'rook', 'bishop', 'knight', ...(variant === 'antichess' ? (['king'] as const) : [])];
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const promoting = pos.board.get(from)?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0);
      for (const p of promoting ? promotions : [undefined]) {
        const move = { from, to, promotion: p };
        const child = pos.clone();
        child.play(move);
        theirs.set(makeUci(move), oraclePerft(child, depth - 1));
      }
    }
  }
  if (pos.pockets) {
    const dropRoles = ['pawn', 'knight', 'bishop', 'rook', 'queen'] as const;
    for (const role of dropRoles) {
      if (pos.pockets[pos.turn][role] <= 0) continue;
      for (const to of pos.dropDests()) {
        if (role === 'pawn' && (to >> 3 === 0 || to >> 3 === 7)) continue;
        const child = pos.clone();
        child.play({ role, to });
        theirs.set(makeUci({ role, to }), oraclePerft(child, depth - 1));
      }
    }
  }
  const keys = new Set([...mine.keys(), ...theirs.keys()]);
  return [...keys].filter((k) => mine.get(k) !== theirs.get(k)).map((k) => `${k}: chaos ${mine.get(k)} chessops ${theirs.get(k)}`);
}

function expectPerft(variant: chaos.ChaosVariant, fen: string, depth: number) {
  const game = chaos.fromFen(fen, { variant });
  const expected = oraclePerft(oracleFrom(variant, fen), depth);
  const actual = chaos.perft(game, depth);
  if (actual !== expected) expect(divide(variant, fen, depth), `${fen} depth ${depth}`).toEqual([]);
  expect(actual).toBe(expected);
}

const CASES: Record<string, { fen: string; depth: number }[]> = {
  standard: [
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 4 },
    { fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', depth: 3 },
    { fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', depth: 4 },
    { fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', depth: 4 },
    { fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', depth: 3 },
  ],
  chess960: [
    { fen: 'bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9', depth: 4 },
    { fen: '2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w HEhe - 1 9', depth: 4 },
    { fen: 'b1q1rrkb/pppppppp/3nn3/8/P7/1PPP4/4PPPP/BQNNRKRB w GE - 1 9', depth: 3 },
    { fen: 'qbbnnrkr/2pp2pp/p7/1p2pp2/8/P3PP2/1PPP1KPP/QBBNNR1R w hf - 0 9', depth: 3 },
    { fen: '1rqbkrbn/1ppppp1p/1n6/p1N3p1/8/2P4P/PP1PPPP1/1RQBKRBN w FBfb - 0 9', depth: 3 },
  ],
  atomic: [
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 4 },
    { fen: 'rn2kb1r/1pp1p2p/p2q1pp1/3P4/2P3b1/4PN2/PP3PPP/R2QKB1R b KQkq - 0 1', depth: 3 },
    { fen: 'rn1qkb1r/p5pp/2p5/3p4/N3P3/5P2/PPP4P/R1BQK3 w Qkq - 0 1', depth: 3 },
    { fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', depth: 3 },
    { fen: 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', depth: 3 },
    { fen: '8/8/8/3k4/3K4/8/1R6/8 w - - 0 1', depth: 4 },
  ],
  antichess: [
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1', depth: 4 },
    { fen: 'rnbqkbnr/pppp1ppp/8/4p3/3P4/8/PPP1PPPP/RNBQKBNR w - - 0 2', depth: 5 },
    { fen: '8/2P5/8/8/8/8/1p6/8 w - - 0 1', depth: 6 },
    { fen: 'rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR b - d3 0 3', depth: 5 },
    { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w - - 0 3', depth: 4 },
    { fen: 'r1b1kb1r/pppp1ppp/2n2n2/4p3/8/2NP4/PPP1PPPP/R1BQKBNR w - - 0 1', depth: 4 },
  ],
  koth: [
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 4 },
    { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPPKPPP/RNBQ1BNR b kq - 1 2', depth: 4 },
    { fen: '8/8/8/8/2k5/8/4K3/8 w - - 0 1', depth: 5 },
    { fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', depth: 3 },
  ],
  threeCheck: [
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 3+3 0 1', depth: 4 },
    { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5Q2/PPPP1PPP/RNB1KBNR w KQkq - 1+3 2 3', depth: 3 },
    { fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 2+1 0 1', depth: 3 },
    { fen: '4k3/8/8/8/8/8/8/R3K2R w KQ - 1+1 0 1', depth: 4 },
  ],
  crazyhouse: [
    { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1', depth: 4 },
    { fen: 'r1bqk2r/pppp1ppp/2n1pn2/8/1bPP4/2N2N2/PP2PPPP/R1BQKB1R[Pp] w KQkq - 0 1', depth: 3 },
    { fen: '4k3/8/8/8/8/8/8/R3K2r[Bn] w Q - 0 1', depth: 4 },
    { fen: '2k5/8/8/8/8/8/8/Q~3K3[Nn] b - - 0 1', depth: 3 },
    { fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R[Pp] w KQkq - 0 1', depth: 2 },
  ],
  horde: [
    { fen: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1', depth: 4 },
    { fen: '4k3/pp4q1/3P2p1/8/P3PP2/PPP2r2/PPP5/PPPP4 b - - 0 1', depth: 4 },
    { fen: 'k7/5p2/4p2P/3p2P1/2p2P2/1p2P2P/p2P2P1/8 b - - 0 1', depth: 4 },
    { fen: 'rnbqkbnr/pppp1ppp/8/8/4pP2/PP1PP1PP/PPPPP1PP/PPPPPPPP b kq f3 0 1', depth: 4 },
  ],
};

describe('chaos perft matches chessops', () => {
  for (const [variant, cases] of Object.entries(CASES)) {
    describe(variant, () => {
      for (const { fen, depth } of cases) {
        it(`${fen} to depth ${depth}`, () => expectPerft(variant as chaos.ChaosVariant, fen, depth));
      }
    });
  }
});

describe('chaos start positions match chessops', () => {
  const start = (variant: chaos.ChaosVariant, seed = 1) =>
    chaos.newGame(chaos.createConfig({ variant, guests: false, fog: false, draft: false }, { format: 'duel', seed }));

  for (const variant of ['standard', 'atomic', 'antichess', 'koth', 'threeCheck', 'crazyhouse', 'horde'] as const) {
    it(`${variant} starts like chessops and perfts the same to depth 3`, () => {
      const game = start(variant);
      const oracle = defaultPosition(ORACLE_RULES[variant]!);
      const fen = makeFen(oracle.toSetup());
      expect(chaos.toFen(game).split(' ')[0]).toBe(fen.split(' ')[0]);
      expect(chaos.perft(game, 3)).toBe(oraclePerft(oracle, 3));
    });
  }

  for (const seed of [7, 2024]) {
    it(`a rolled Chess960 setup (seed ${seed}) perfts like chessops`, () => {
      const game = start('chess960', seed);
      const fen = chaos.toFen(game);
      expect(chaos.perft(game, 3)).toBe(oraclePerft(oracleFrom('chess960', fen), 3));
    });
  }
});
