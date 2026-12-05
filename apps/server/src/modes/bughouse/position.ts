import { type Color, DROP_ROLES, type DropRole, type Pocket } from '@rok/shared';
import { between, kingCastlesTo, type Move, makeSquare, opposite, parseUci, type Role, SquareSet } from 'chessops';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { Crazyhouse } from 'chessops/variant';

// chessops is GPL, so it stays inside this folder: everything leaving it is plain strings and numbers.

const ROLES: Record<DropRole, Role> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

/** Crazyhouse FEN of the start position: pockets in brackets, promoted pieces marked with `~`. */
export const START_FEN = makeFen(Crazyhouse.default().toSetup());

export function parsePosition(fen: string): Crazyhouse {
  return parseFen(fen)
    .chain((setup) => Crazyhouse.fromSetup(setup))
    .unwrap();
}

export const serialize = (pos: Crazyhouse): string => makeFen(pos.toSetup());

export const parseMove = (notation: string): Move | undefined => parseUci(notation);

/**
 * `waiting`: the side to move has no legal move right now but isn't mated. In bughouse a check that
 * a drop could block is not mate, even with an empty pocket, and a stalemated player is not lost
 * either: both just wait for their partner to send a piece while their clock runs.
 */
export type BoardStatus = 'playing' | 'waiting' | 'checkmate';

export function statusOf(pos: Crazyhouse): BoardStatus {
  const ctx = pos.ctx();
  if (pos.hasDests(ctx)) return 'playing';
  if (ctx.checkers.isEmpty() || ctx.king === undefined) return 'waiting';
  const checker = ctx.checkers.singleSquare();
  // Any empty square between a lone slider and the king could take a dropped piece (a knight or
  // bishop fits on the back rank where a pawn can't), so the player may still be saved.
  if (checker !== undefined && between(checker, ctx.king).nonEmpty()) return 'waiting';
  return 'checkmate';
}

/**
 * Plays a legal `move` on `pos`. Whatever it captures goes to the partner on `partnerPos` (the other
 * color there) instead of the mover's own pocket; chessops already turns a captured promoted piece
 * back into a pawn. Mutates both positions and returns the SAN, or null if the move is illegal.
 */
export function playMove(pos: Crazyhouse, partnerPos: Crazyhouse, move: Move): string | null {
  if (!pos.isLegal(move) || !pos.pockets || !partnerPos.pockets) return null;
  const mover = pos.turn;
  const before = pos.pockets[mover].clone();
  // chessops checks for crazyhouse mate (we judge mate ourselves) and writes pawn drops as `@e4`.
  const san = makeSanAndPlay(pos, move).replace(/[+#]$/, '').replace(/^@/, 'P@');
  const own = pos.pockets[mover];
  const partner = partnerPos.pockets[opposite(mover)];
  for (const letter of DROP_ROLES) {
    const role = ROLES[letter];
    const gained = own[role] - before[role];
    if (gained > 0) {
      own[role] -= gained;
      partner[role] += gained;
    }
  }
  const status = statusOf(pos);
  return san + (status === 'checkmate' ? '#' : pos.isCheck() ? '+' : '');
}

/** Legal board moves for the side to move in UCI, castling as the king's two-square step. */
export function legalMoves(pos: Crazyhouse): string[] {
  const out: string[] = [];
  const own = pos.board[pos.turn];
  for (const [from, dests] of pos.allDests()) {
    const role = pos.board.getRole(from);
    for (const to of dests) {
      // chessops encodes castling as the king taking its own rook.
      if (role === 'king' && own.has(to)) {
        out.push(makeSquare(from) + makeSquare(kingCastlesTo(pos.turn, to > from ? 'h' : 'a')));
      } else if (role === 'pawn' && SquareSet.backranks().has(to)) {
        for (const promo of ['q', 'r', 'b', 'n']) out.push(makeSquare(from) + makeSquare(to) + promo);
      } else {
        out.push(makeSquare(from) + makeSquare(to));
      }
    }
  }
  return out;
}

/** Squares each pocket piece of the side to move may be dropped on. */
export function legalDrops(pos: Crazyhouse): Record<DropRole, string[]> {
  const dests = pos.dropDests();
  const pocket = pos.pockets?.[pos.turn];
  const out = { p: [], n: [], b: [], r: [], q: [] } as Record<DropRole, string[]>;
  if (!pocket) return out;
  for (const letter of DROP_ROLES) {
    if (pocket[ROLES[letter]] <= 0) continue;
    const squares = letter === 'p' ? dests.diff(SquareSet.backranks()) : dests;
    out[letter] = [...squares].map(makeSquare);
  }
  return out;
}

export function pocketOf(pos: Crazyhouse, color: Color): Pocket {
  const side = pos.pockets?.[color];
  return {
    p: side?.pawn ?? 0,
    n: side?.knight ?? 0,
    b: side?.bishop ?? 0,
    r: side?.rook ?? 0,
    q: side?.queen ?? 0,
  };
}

/** Both pockets crazyhouse style, white's pieces in capitals: `PNp`. */
export function pocketString(pos: Crazyhouse): string {
  const white = pocketOf(pos, 'white');
  const black = pocketOf(pos, 'black');
  return DROP_ROLES.map((r) => r.toUpperCase().repeat(white[r]) + r.repeat(black[r])).join('');
}

/** Plain FEN without pockets or promotion marks, as standard board renderers expect. */
export function boardFen(pos: Crazyhouse): string {
  const setup = pos.toSetup();
  setup.board.promoted = SquareSet.empty();
  return makeFen({ ...setup, pockets: undefined });
}

export const promotedSquares = (pos: Crazyhouse): string[] => [...pos.board.promoted].map(makeSquare);

/** UCI squares of a move for highlighting; `from` is null for a drop. */
export function moveSquares(notation: string): { from: string | null; to: string } {
  return notation[1] === '@' ? { from: null, to: notation.slice(2, 4) } : { from: notation.slice(0, 2), to: notation.slice(2, 4) };
}
