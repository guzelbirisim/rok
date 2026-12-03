import { ARMIES, type Army, type ArmyStatus, type Board, type PieceType, parseSquare, SIZE } from './board';
import { type FourGame, findMove, newGame, play, positionOf, type Variant } from './game';
import { legalMoves, moveUci } from './moves';

const ARMY_BY_LETTER: Record<string, Army> = { r: 'red', b: 'blue', y: 'yellow', g: 'green' };

export interface Setup {
  variant?: Variant;
  turn?: Army;
  status?: Partial<Record<Army, ArmyStatus>>;
  points?: Partial<Record<Army, number>>;
  /** Keep castling rights for rooks still on their start squares. Off by default. */
  castling?: boolean;
}

/**
 * A game with only the given pieces: `{ h1: 'rK', a7: 'bK', d8: 'rQ+' }` (army letter, piece letter,
 * `+` for a promoted piece). Repetition history starts empty.
 */
export function gameWith(pieces: Record<string, string>, setup: Setup = {}): FourGame {
  const game = newGame(setup.variant ?? 'ffa');
  const board: Board = Array.from({ length: SIZE * SIZE }, () => null);
  for (const [name, code] of Object.entries(pieces)) {
    const square = parseSquare(name);
    const army = ARMY_BY_LETTER[code[0]!];
    if (square === null || !army) throw new Error(`Bad piece ${name}=${code}`);
    board[square] = { army, type: code[1]!.toLowerCase() as PieceType, ...(code[2] === '+' ? { promoted: true as const } : {}) };
  }
  game.board = board;
  game.positions = [];
  for (const army of ARMIES) {
    game.players[army].status = setup.status?.[army] ?? 'active';
    game.players[army].reason =
      game.players[army].status === 'active' ? null : game.players[army].status === 'zombie' ? 'resigned' : 'empty';
    game.players[army].points = setup.points?.[army] ?? 0;
    if (!setup.castling) game.castling[army] = [];
  }
  game.turn = setup.turn ?? 'red';
  return game;
}

/** UCI moves `army` may play now, sorted. */
export function movesOf(game: FourGame, army: Army = game.turn): string[] {
  return legalMoves(positionOf(game), army).map(moveUci).sort();
}

/** Plays UCI moves for whoever is to move; walking kings use `random`. */
export function playAll(game: FourGame, ucis: string[], random: () => number = () => 0): FourGame {
  let g = game;
  for (const uci of ucis) {
    const move = findMove(g, uci);
    if (!move) throw new Error(`${g.turn} can't play ${uci}; legal: ${movesOf(g).join(' ')}`);
    g = play(g, move, random);
  }
  return g;
}
