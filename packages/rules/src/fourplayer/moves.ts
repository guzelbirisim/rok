import {
  ARMIES,
  type Army,
  type ArmyStatus,
  type Board,
  FORWARD,
  fileOf,
  KING_START,
  offset,
  type Piece,
  type PromotionType,
  partnerOf,
  rankOf,
  relativeRank,
  SQUARES,
  squareName,
} from './board';

export interface Move {
  from: number;
  to: number;
  promotion?: PromotionType;
  /** Castling: the rook's jump. */
  rook?: { from: number; to: number };
  /** En passant: where the captured pawn stood. */
  takes?: number;
  /** Double step: the square skipped, open to en passant until this army moves again. */
  skipped?: number;
}

export interface EnPassant {
  /** The skipped square a capturing pawn lands on. */
  square: number;
  /** Where the double-stepped pawn stands. */
  pawn: number;
}

/** Everything move generation needs to know besides the pieces. */
export interface Position {
  board: Board;
  status: Readonly<Record<Army, ArmyStatus>>;
  teams: boolean;
  /** Rook start squares each army may still castle with. */
  castling: Readonly<Record<Army, readonly number[]>>;
  enPassant: Readonly<Partial<Record<Army, EnPassant>>>;
}

const ORTHOGONAL = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const DIAGONAL = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
const ALL_DIRECTIONS = [...ORTHOGONAL, ...DIAGONAL];
const KNIGHT_JUMPS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;

/** FFA promotes on the 8th rank (the board's middle) to a queen only; Teams on the 11th with any piece. */
export const PROMOTION_RANK = { ffa: 7, teams: 10 } as const;
const TEAM_PROMOTIONS: readonly PromotionType[] = ['q', 'r', 'b', 'n'];

/** Live pieces move, attack and score. Eliminated armies are grey obstacles; a zombie keeps only its king. */
export function isLive(status: Readonly<Record<Army, ArmyStatus>>, piece: Piece): boolean {
  const s = status[piece.army];
  return s === 'active' || (s === 'zombie' && piece.type === 'k');
}

export function areEnemies(teams: boolean, a: Army, b: Army): boolean {
  return a !== b && !(teams && partnerOf(a) === b);
}

export function moveUci(move: Move): string {
  return squareName(move.from) + squareName(move.to) + (move.promotion ?? '');
}

export function kingSquare(board: Board, army: Army): number | null {
  for (const s of SQUARES) {
    const p = board[s];
    if (p?.type === 'k' && p.army === army) return s;
  }
  return null;
}

/** Whether a live piece of an enemy of `army` attacks `square`. */
export function attackedFor(pos: Position, square: number, army: Army, board: Board = pos.board): boolean {
  return attacked(board, square, (p) => isLive(pos.status, p) && areEnemies(pos.teams, p.army, army));
}

/** Whether any piece that `isAttacker` accepts attacks `square`. Works backward from the square. */
export function attacked(board: Board, square: number, isAttacker: (piece: Piece) => boolean): boolean {
  const hits = (s: number | null, types: string): boolean => {
    if (s === null) return false;
    const p = board[s];
    return !!p && types.includes(p.type) && isAttacker(p);
  };
  for (const [df, dr] of KNIGHT_JUMPS) if (hits(offset(square, df, dr), 'n')) return true;
  for (const [df, dr] of ALL_DIRECTIONS) if (hits(offset(square, df, dr), 'k')) return true;
  const slide = (dirs: readonly (readonly [number, number])[], types: string): boolean => {
    for (const [df, dr] of dirs) {
      let s = offset(square, df, dr);
      while (s !== null && !board[s]) s = offset(s, df, dr);
      if (hits(s, types)) return true;
    }
    return false;
  };
  if (slide(ORTHOGONAL, 'rq') || slide(DIAGONAL, 'bq')) return true;
  for (const army of ARMIES) {
    const [fx, fr] = FORWARD[army];
    // A pawn of `army` takes one step forward and one step sideways; sideways is the other axis.
    for (const side of [1, -1]) {
      const s = offset(square, -fx + side * fr, -fr + side * fx);
      if (s === null) continue;
      const p = board[s];
      if (p?.type === 'p' && p.army === army && isAttacker(p)) return true;
    }
  }
  return false;
}

export function inCheck(pos: Position, army: Army): boolean {
  const king = kingSquare(pos.board, army);
  return king !== null && attackedFor(pos, king, army);
}

/** The board after `move`, and what it captured. */
export function applyToBoard(board: Board, move: Move): { board: Board; captured: Piece | null } {
  const next = board.slice();
  const piece = next[move.from]!;
  let captured = next[move.to] ?? null;
  if (move.takes !== undefined) {
    captured = next[move.takes] ?? null;
    next[move.takes] = null;
  }
  next[move.to] = move.promotion ? { army: piece.army, type: move.promotion, promoted: true } : piece;
  next[move.from] = null;
  if (move.rook) {
    next[move.rook.to] = next[move.rook.from] ?? null;
    next[move.rook.from] = null;
  }
  return { board: next, captured };
}

/** Moves that follow piece movement rules, ignoring whether they leave the mover's king in check. */
export function pseudoMoves(pos: Position, army: Army): Move[] {
  const moves: Move[] = [];
  const { board } = pos;
  const canTake = (target: Piece) => target.army !== army && !(pos.teams && partnerOf(army) === target.army);
  const promotions: readonly PromotionType[] = pos.teams ? TEAM_PROMOTIONS : ['q'];
  const promotionRank = pos.teams ? PROMOTION_RANK.teams : PROMOTION_RANK.ffa;

  const pushPawn = (move: Move) => {
    if (relativeRank(army, move.to) === promotionRank) for (const promotion of promotions) moves.push({ ...move, promotion });
    else moves.push(move);
  };

  for (const from of SQUARES) {
    const piece = board[from];
    if (!piece || piece.army !== army || !isLive(pos.status, piece)) continue;
    const step = (df: number, dr: number, slide: boolean) => {
      let to = offset(from, df, dr);
      while (to !== null) {
        const target = board[to];
        if (target) {
          if (canTake(target)) moves.push({ from, to });
          return;
        }
        moves.push({ from, to });
        if (!slide) return;
        to = offset(to, df, dr);
      }
    };
    switch (piece.type) {
      case 'p': {
        const [fx, fr] = FORWARD[army];
        const one = offset(from, fx, fr);
        if (one !== null && !board[one]) {
          pushPawn({ from, to: one });
          const two = relativeRank(army, from) === 1 ? offset(one, fx, fr) : null;
          if (two !== null && !board[two]) moves.push({ from, to: two, skipped: one });
        }
        for (const side of [1, -1]) {
          const to = offset(from, fx + side * fr, fr + side * fx);
          if (to === null) continue;
          const target = board[to];
          if (target) {
            if (canTake(target)) pushPawn({ from, to });
            continue;
          }
          for (const other of ARMIES) {
            const ep = pos.enPassant[other];
            if (!ep || ep.square !== to || pos.status[other] !== 'active' || !areEnemies(pos.teams, army, other)) continue;
            const victim = board[ep.pawn];
            if (victim?.type === 'p' && victim.army === other) pushPawn({ from, to, takes: ep.pawn });
          }
        }
        break;
      }
      case 'n':
        for (const [df, dr] of KNIGHT_JUMPS) step(df, dr, false);
        break;
      case 'b':
        for (const [df, dr] of DIAGONAL) step(df, dr, true);
        break;
      case 'r':
        for (const [df, dr] of ORTHOGONAL) step(df, dr, true);
        break;
      case 'q':
        for (const [df, dr] of ALL_DIRECTIONS) step(df, dr, true);
        break;
      case 'k':
        for (const [df, dr] of ALL_DIRECTIONS) step(df, dr, false);
        if (from === KING_START[army]) moves.push(...castles(pos, army, from));
        break;
    }
  }
  return moves;
}

/**
 * The king jumps two squares toward the rook and the rook lands on the square the king crossed.
 * Only active armies castle: a walking king's rooks are grey and never move.
 */
function castles(pos: Position, army: Army, king: number): Move[] {
  const rights = pos.castling[army];
  if (pos.status[army] !== 'active' || rights.length === 0 || attackedFor(pos, king, army)) return [];
  const moves: Move[] = [];
  for (const rook of rights) {
    const piece = pos.board[rook];
    if (piece?.type !== 'r' || piece.army !== army) continue;
    const df = Math.sign(fileOf(rook) - fileOf(king));
    const dr = Math.sign(rankOf(rook) - rankOf(king));
    let clear = true;
    for (let s = offset(king, df, dr); s !== null && s !== rook; s = offset(s, df, dr)) if (pos.board[s]) clear = false;
    const cross = offset(king, df, dr)!;
    const land = offset(cross, df, dr)!;
    if (!clear || attackedFor(pos, cross, army) || attackedFor(pos, land, army)) continue;
    moves.push({ from: king, to: land, rook: { from: rook, to: cross } });
  }
  return moves;
}

/** Moves that don't leave the mover's own king attacked by a live enemy. */
export function legalMoves(pos: Position, army: Army): Move[] {
  return pseudoMoves(pos, army).filter((move) => {
    const { board } = applyToBoard(pos.board, move);
    const king = board[move.to]?.type === 'k' ? move.to : kingSquare(board, army);
    return king === null || !attackedFor(pos, king, army, board);
  });
}
