import type { ChaosConfig } from './config';
import { type ArmyId, fileOf, laneOf, squareName } from './geometry';
import {
  advance,
  type ChaosMove,
  enemiesOf,
  isVariantOver,
  kingAttacked,
  legalMovesAt,
  nextTurn,
  perftAt,
  type Rules,
  rulesOf,
  turnToStones,
} from './moves';
import { PIECES } from './pieces';
import { activeArmies, armyState, kingSquares, type OutReason, type Placed, type Position, positionKey, startPosition } from './position';

/**
 * How a game ended. `winner` is null for a draw.
 * - checkmate, stalemate (a draw, except in Antichess where the stalemated side wins)
 * - kingCaptured / explosion: a duel without check (Fog) or Atomic lost its king
 * - hill (King of the Hill), threeChecks, allLost (Antichess: you lost every piece and win),
 *   hordeCaptured (Black took every Horde pawn)
 * - lastStanding: the last army left in a free-for-all
 * - resigned, timeout, abandoned: the loser gave up or ran out of time in a duel
 * - fiftyMoves, repetition (third time), bareKings (only kings left), agreement
 */
export type OutcomeReason =
  | 'checkmate'
  | 'stalemate'
  | 'kingCaptured'
  | 'explosion'
  | 'hill'
  | 'threeChecks'
  | 'allLost'
  | 'hordeCaptured'
  | 'lastStanding'
  | 'resigned'
  | 'timeout'
  | 'abandoned'
  | 'fiftyMoves'
  | 'repetition'
  | 'bareKings'
  | 'agreement';

export interface ChaosOutcome {
  winner: ArmyId | null;
  reason: OutcomeReason;
}

export interface HistoryEntry {
  army: ArmyId;
  /** Move id, as accepted by `findMove`. */
  id: string;
  /** SAN-like notation: `Nf3`, `exd6`, `O-O`, `N@f3`, `Mc3xe5xc7`, `e8=Q+`. */
  san: string;
  from: number;
  to: number;
}

/** A whole game: plain JSON you can store as is (or with `serialize`). Never mutated; every change returns a new one. */
export interface ChaosGame {
  v: 1;
  config: ChaosConfig;
  position: Position;
  history: HistoryEntry[];
  /** Position keys since the last capture or pawn move, for repetition. */
  keys: string[];
  outcome: ChaosOutcome | null;
}

/** Starts a game. Draft games need every seated army's placement (see `draft.ts`). */
export function newGame(config: ChaosConfig, placements?: Partial<Record<ArmyId, readonly Placed[]>>): ChaosGame {
  const position = startPosition(config, placements);
  const r = rulesOf(config);
  const game: ChaosGame = { v: 1, config, position, history: [], keys: [positionKey(r.geo, position)], outcome: null };
  return { ...game, outcome: decide(r, position, game.keys) };
}

export function legalMoves(game: ChaosGame): ChaosMove[] {
  return game.outcome ? [] : legalMovesAt(rulesOf(game.config), game.position);
}

/**
 * A move's id: `e2e4`, `e7e8q` (promotion), `N@f3` (drop), king square + rook square for castling
 * (`e1h1`, as in Chess960), and every landing square for a draughts jump (`c3e5c7`).
 */
export function moveId(config: ChaosConfig, move: ChaosMove): string {
  const { geo } = rulesOf(config);
  const name = (sq: number) => squareName(geo, sq);
  if (move.drop) return `${PIECES[move.drop].letter}@${name(move.to)}`;
  if (move.castle) return name(move.from) + name(move.castle.rook);
  if (move.path) return name(move.from) + move.path.map(name).join('');
  const promotion = move.promotion && move.promotion !== 'd' ? move.promotion : '';
  return name(move.from) + name(move.to) + promotion;
}

export function findMove(game: ChaosGame, id: string): ChaosMove | null {
  return legalMoves(game).find((move) => moveId(game.config, move) === id) ?? null;
}

function sanOf(r: Rules, pos: Position, move: ChaosMove, legal: readonly ChaosMove[]): string {
  const name = (sq: number) => squareName(r.geo, sq);
  if (move.drop) return `${PIECES[move.drop].letter}@${name(move.to)}`;
  if (move.castle) return laneOf(pos.turn, move.castle.rook) > laneOf(pos.turn, move.from) ? 'O-O' : 'O-O-O';
  const piece = pos.board[move.from]!;
  const letter = PIECES[piece.kind].letter;
  const promotion = move.promotion ? `=${PIECES[move.promotion].letter}` : '';
  if (move.path) return `${letter}${name(move.from)}${move.path.map((sq) => `x${name(sq)}`).join('')}${promotion}`;
  const takes = move.captures ? 'x' : '';
  if (piece.kind === 'p') {
    // On the cross board a pawn's file says little (side armies walk along ranks), so name the square.
    const origin = takes ? (r.geo.shape === '8x8' ? name(move.from)[0] : name(move.from)) : '';
    return `${origin}${takes}${name(move.to)}${promotion}`;
  }
  const rivals = legal.filter(
    (m) => m.to === move.to && m.from !== move.from && !m.drop && !m.castle && !m.path && pos.board[m.from]?.kind === piece.kind,
  );
  let which = '';
  if (rivals.length > 0) {
    const file = fileOf(r.geo, move.from);
    const sameFile = rivals.some((m) => fileOf(r.geo, m.from) === file);
    const sameRank = rivals.some((m) => Math.floor(m.from / r.geo.width) === Math.floor(move.from / r.geo.width));
    const square = name(move.from);
    which = !sameFile ? square[0]! : !sameRank ? square.slice(1) : square;
  }
  return `${letter}${which}${takes}${name(move.to)}${promotion}`;
}

const pieceCount = (pos: Position, army: ArmyId) => pos.board.reduce((n, p) => n + (p?.army === army ? 1 : 0), 0);

/** Judges the position after a move (or at the start): null while the game goes on. */
function decide(r: Rules, pos: Position, keys: readonly string[]): ChaosOutcome | null {
  const active = activeArmies(pos);
  const ffa = r.config.format === 'ffa';
  if (ffa && active.length === 1) return { winner: active[0]!, reason: 'lastStanding' };
  if (!ffa) {
    if (active.length === 1) {
      const loser = pos.armies.find((a) => a.out)!;
      return { winner: active[0]!, reason: loser.out?.reason === 'exploded' ? 'explosion' : 'kingCaptured' };
    }
    if (r.variant === 'koth') {
      const king = r.geo.hill.map((sq) => pos.board[sq]).find((p) => p?.kind === 'k');
      if (king && king.army !== 'grey') return { winner: king.army, reason: 'hill' };
    }
    if (r.variant === 'threeCheck') {
      const winner = pos.armies.find((a) => a.checks >= 3);
      if (winner) return { winner: winner.id, reason: 'threeChecks' };
    }
    if (r.variant === 'horde') {
      const wiped = pos.armies.find((a) => pieceCount(pos, a.id) === 0);
      if (wiped) return { winner: active.find((a) => a !== wiped.id)!, reason: 'hordeCaptured' };
    }
    if (r.variant === 'antichess' && pieceCount(pos, pos.turn) === 0) return { winner: pos.turn, reason: 'allLost' };
    if (legalMovesAt(r, pos).length === 0) {
      if (r.variant === 'antichess') return { winner: pos.turn, reason: 'stalemate' };
      const kings = kingSquares(r.geo, pos.board, pos.turn);
      const checked = r.check && kings.some((k) => kingAttacked(r, pos.board, k, enemiesOf(pos, pos.turn)));
      return checked ? { winner: enemiesOf(pos, pos.turn)[0]!, reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
    }
  }
  if (pos.halfmove >= 50 * active.length) return { winner: null, reason: 'fiftyMoves' };
  const key = keys[keys.length - 1];
  if (keys.filter((k) => k === key).length >= 3) return { winner: null, reason: 'repetition' };
  const pocketsEmpty = pos.armies.every((a) => Object.values(a.pocket).every((n) => !n));
  const onlyKings = pos.board.every((p) => !p || p.kind === 'k');
  // Without check (Fog, free-for-all) bare kings can still hunt each other.
  if (r.check && onlyKings && pocketsEmpty) return { winner: null, reason: 'bareKings' };
  return null;
}

/**
 * In a free-for-all an army with no legal move is knocked out (its pieces turn to stones) and the
 * turn moves on, so the game never stalls.
 */
function skipStuck(r: Rules, pos: Position): Position {
  let current = pos;
  while (r.config.format === 'ffa' && !isVariantOver(r, current) && legalMovesAt(r, current).length === 0) {
    current = knockOut(current, current.turn, 'stalemated');
  }
  return current;
}

function knockOut(pos: Position, army: ArmyId, reason: OutReason): Position {
  const board = pos.board.slice();
  turnToStones(board, army);
  const armies = pos.armies.map((a) => (a.id === army ? { ...a, out: { reason, ply: pos.ply } } : a));
  return { ...pos, board, armies, turn: pos.turn === army ? nextTurn(armies, army) : pos.turn, ep: pos.ep?.army === army ? null : pos.ep };
}

/** Plays a legal move (one from `legalMoves` or `findMove`) and returns the new game. */
export function play(game: ChaosGame, move: ChaosMove): ChaosGame {
  if (game.outcome) throw new Error('The game is over.');
  const r = rulesOf(game.config);
  const before = game.position;
  let san = sanOf(r, before, move, legalMovesAt(r, before));
  const position = skipStuck(r, advance(r, before, move));
  const key = positionKey(r.geo, position);
  const keys = position.halfmove === 0 ? [key] : [...game.keys, key];
  const outcome = decide(r, position, keys);
  if (r.check && outcome?.reason === 'checkmate') san += '#';
  else if (r.check && kingSquares(r.geo, position.board, position.turn).some((k) => kingAttacked(r, position.board, k, [before.turn]))) {
    san += '+';
  }
  const entry: HistoryEntry = { army: before.turn, id: moveId(game.config, move), san, from: move.from, to: move.to };
  return { ...game, position, history: [...game.history, entry], keys, outcome };
}

/**
 * The army gives up (resigned, out of time, left). In a duel the other side wins. In a
 * free-for-all the army is knocked out, its pieces turn to stones, and the last one standing wins.
 */
export function resign(game: ChaosGame, army: ArmyId, reason: 'resigned' | 'timeout' | 'abandoned'): ChaosGame {
  if (game.outcome || armyState(game.position, army).out) return game;
  if (game.config.format === 'duel') {
    return { ...game, outcome: { winner: game.config.armies.find((a) => a !== army)!, reason } };
  }
  const r = rulesOf(game.config);
  const position = skipStuck(r, knockOut(game.position, army, reason));
  return { ...game, position, outcome: decide(r, position, game.keys) };
}

/** Ends the game in a draw, for example by agreement. */
export function drawGame(game: ChaosGame): ChaosGame {
  return game.outcome ? game : { ...game, outcome: { winner: null, reason: 'agreement' } };
}

/** A uniformly random legal move (the free-for-all per-move timer plays one), or null when there is none. */
export function randomMove(game: ChaosGame, random: () => number): ChaosMove | null {
  const moves = legalMoves(game);
  return moves.length > 0 ? moves[Math.floor(random() * moves.length)]! : null;
}

/** Whether the side to move is in check (always false in games without check). */
export function inCheck(game: ChaosGame): boolean {
  const r = rulesOf(game.config);
  const pos = game.position;
  return r.check && kingSquares(r.geo, pos.board, pos.turn).some((k) => kingAttacked(r, pos.board, k, enemiesOf(pos, pos.turn)));
}

/** Leaf positions `depth` plies ahead (move generator test). */
export function perft(game: ChaosGame, depth: number): number {
  return perftAt(rulesOf(game.config), game.position, depth);
}
