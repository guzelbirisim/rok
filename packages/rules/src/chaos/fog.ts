import type { ChaosConfig } from './config';
import { type ChaosGame, type ChaosOutcome, inCheck, legalMoves, moveId } from './game';
import { type ArmyId, depthOf, step, wrapStep } from './geometry';
import { type ChaosMove, pseudoMoves, type Rules, rulesOf } from './moves';
import { DRAUGHTS_JUMPS } from './pieces';
import { type BoardCell, encodeBoard, kingSquares, type OutReason, type Pocket, type Position } from './position';

/**
 * Squares `army` can see under Fog of war: its own pieces, every square they could move to, every
 * square where they could take an enemy (up to and including the first piece in the way), and pawn
 * push squares. Returns one flag per board square.
 */
export function visibleSquares(r: Rules, pos: Position, army: ArmyId): boolean[] {
  const { geo } = r;
  const { board } = pos;
  const seen = Array.from({ length: board.length }, () => false);
  const a = r.armies[army];
  if (!a) return seen;
  const ray = (from: number, dx: number, dy: number, wrap: boolean) => {
    let sq = wrap ? wrapStep(geo, from, dx, dy) : step(geo, from, dx, dy);
    while (sq >= 0 && sq !== from) {
      seen[sq] = true;
      if (board[sq]) return sq;
      sq = wrap ? wrapStep(geo, sq, dx, dy) : step(geo, sq, dx, dy);
    }
    return -1;
  };
  for (const from of geo.squares) {
    const piece = board[from];
    if (piece?.army !== army) continue;
    seen[from] = true;
    for (const m of a.movement[piece.kind]) {
      switch (m.type) {
        case 'leap':
          for (const [dx, dy] of m.vectors) {
            const to = step(geo, from, dx, dy);
            if (to >= 0) seen[to] = true;
          }
          break;
        case 'ride':
        case 'wrap':
          for (const [dx, dy] of m.vectors) ray(from, dx, dy, m.type === 'wrap');
          break;
        case 'hop':
          for (const [dx, dy] of m.vectors) {
            const screen = ray(from, dx, dy, false);
            if (screen >= 0) ray(screen, dx, dy, false);
          }
          break;
        case 'pawn': {
          const one = step(geo, from, a.forward[0], a.forward[1]);
          if (one >= 0) seen[one] = true;
          if (one >= 0 && !board[one] && depthOf(army, from) <= 1) {
            const two = step(geo, one, a.forward[0], a.forward[1]);
            if (two >= 0) seen[two] = true;
          }
          for (const [dx, dy] of a.pawnCaptures) {
            const to = step(geo, from, dx, dy);
            if (to >= 0) seen[to] = true;
          }
          break;
        }
        case 'draughts':
          for (const [dx, dy] of [...m.steps, ...DRAUGHTS_JUMPS]) {
            const to = step(geo, from, dx, dy);
            if (to >= 0) seen[to] = true;
          }
          break;
      }
    }
  }
  // Landing squares of jumps and castling, and the pawn an en passant capture takes.
  for (const move of pseudoMoves(r, pos, army, false)) {
    seen[move.to] = true;
    for (const sq of move.captures ?? []) seen[sq] = true;
    for (const sq of move.path ?? []) seen[sq] = true;
  }
  return seen;
}

/** A legal move as the client gets it: the engine move plus its id for `findMove`. */
export type ViewMove = ChaosMove & { id: string };

export interface ChaosArmyView {
  id: ArmyId;
  out: OutReason | null;
  /** Null when hidden by fog. */
  pocket: Pocket | null;
  checks: number;
}

/** What one viewer may see. Plain JSON, small enough to send on every move. */
export interface ChaosView {
  config: ChaosConfig;
  width: number;
  height: number;
  /** The army this view is for; null for spectators (who see everything). */
  viewer: ArmyId | null;
  /** True when fog hides part of the board for this viewer. */
  fogged: boolean;
  /** Board text (see `decodeBoard`); `?` marks squares hidden by fog. */
  board: string;
  turn: ArmyId | null;
  armies: ChaosArmyView[];
  /** The last move's squares; a square is null when fog hides it. Drops have `from` null. */
  lastMove: { from: number | null; to: number | null } | null;
  /** Squares of kings in check (games with check only). */
  checks: number[];
  /** The viewer's legal moves when it is their turn, else empty. */
  moves: ViewMove[];
  ply: number;
  outcome: ChaosOutcome | null;
}

/**
 * The view for `viewer` (null: spectator). Fog hides squares the viewer can't see, the other
 * pockets, and the parts of the last move that happened in the dark. Once the game is over
 * everyone sees everything.
 */
export function viewFor(game: ChaosGame, viewer: ArmyId | null): ChaosView {
  const r = rulesOf(game.config);
  const pos = game.position;
  const fogged = game.config.fog && viewer !== null && !game.outcome;
  const seen = fogged ? visibleSquares(r, pos, viewer) : null;
  const cells: BoardCell[] = pos.board.map((piece, sq) => (seen && !seen[sq] ? (r.geo.playable[sq] ? 'fog' : null) : piece));
  const last = game.history[game.history.length - 1];
  const show = (sq: number) => (sq < 0 ? null : !seen || seen[sq] || last?.army === viewer ? sq : null);
  const turn = game.outcome ? null : pos.turn;
  return {
    config: game.config,
    width: r.geo.width,
    height: r.geo.height,
    viewer,
    fogged,
    board: encodeBoard(r.geo, cells),
    turn,
    armies: pos.armies.map((a) => ({
      id: a.id,
      out: a.out?.reason ?? null,
      pocket: fogged && a.id !== viewer ? null : a.pocket,
      checks: a.checks,
    })),
    lastMove: last ? { from: show(last.from), to: show(last.to) } : null,
    checks: inCheck(game) ? kingSquares(r.geo, pos.board, pos.turn) : [],
    moves: turn !== null && turn === viewer ? legalMoves(game).map((move) => ({ ...move, id: moveId(game.config, move) })) : [],
    ply: pos.ply,
    outcome: game.outcome,
  };
}

/** Move list for a viewer: under fog, other armies' moves show as `?` until the game ends. */
export function historyFor(game: ChaosGame, viewer: ArmyId | null): { army: ArmyId; san: string }[] {
  const hide = game.config.fog && viewer !== null && !game.outcome;
  return game.history.map((entry) => ({ army: entry.army, san: hide && entry.army !== viewer ? '?' : entry.san }));
}
