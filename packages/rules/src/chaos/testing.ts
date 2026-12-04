import { type ChaosMutators, createConfig } from './config';
import { type ChaosGame, findMove, legalMoves, moveId, newGame, play } from './game';
import { type ArmyId, type Geometry, parseSquare } from './geometry';
import { rulesOf } from './moves';
import { kindOfLetter, type Piece, type PieceOwner } from './pieces';
import { positionKey } from './position';

const OWNERS: Record<string, PieceOwner> = { w: 'white', b: 'black', r: 'red', u: 'blue', y: 'yellow', g: 'green', x: 'grey' };

/** A free-for-all game (all four seats unless given) with default mutators overridden. */
export function ffaGame(mutators: Partial<ChaosMutators> = {}, armies?: ArmyId[]): ChaosGame {
  const config = createConfig(
    { variant: 'standard', guests: false, fog: false, draft: false, ...mutators },
    { format: 'ffa', seed: 1, armies },
  );
  return newGame(config);
}

export function duelGame(mutators: Partial<ChaosMutators> = {}, seed = 1): ChaosGame {
  return newGame(createConfig({ variant: 'standard', guests: false, fog: false, draft: false, ...mutators }, { format: 'duel', seed }));
}

/**
 * Replaces the board with `pieces` (`{ e1: 'wK', h14: 'yQ' }`: owner letter w b r u y g x, then the
 * piece letter), with no castling rights, and gives the turn to `turn`.
 */
export function withBoard(game: ChaosGame, pieces: Record<string, string>, turn: ArmyId = game.position.turn): ChaosGame {
  const { geo } = rulesOf(game.config);
  const board: (Piece | null)[] = game.position.board.map(() => null);
  for (const [name, token] of Object.entries(pieces)) {
    const sq = parseSquare(geo, name);
    const army = OWNERS[token[0]!];
    const kind = kindOfLetter(token[1]!);
    if (sq === null || !army || !kind) throw new Error(`Bad piece ${name}: ${token}`);
    board[sq] = { army, kind };
  }
  const armies = game.position.armies.map((a) => ({
    ...a,
    castling: [],
    royal: game.config.variant !== 'antichess' && board.some((p) => p?.army === a.id && p.kind === 'k'),
  }));
  const position = { ...game.position, board, armies, turn, ep: null };
  return { ...game, position, keys: [positionKey(geo, position)] };
}

export const square = (geo: Geometry, name: string): number => parseSquare(geo, name)!;

/** Sorted ids of the legal moves, optionally only those starting on `from`. */
export function movesOf(game: ChaosGame, from?: string): string[] {
  return legalMoves(game)
    .map((move) => moveId(game.config, move))
    .filter((id) => from === undefined || id.startsWith(from))
    .sort();
}

export function playIds(game: ChaosGame, ids: readonly string[]): ChaosGame {
  return ids.reduce((g, id) => {
    const move = findMove(g, id);
    if (!move) throw new Error(`Illegal move ${id}; legal: ${movesOf(g).join(' ')}`);
    return play(g, move);
  }, game);
}
