import type { Side } from './standard';

/** A piece that can sit in a capture tray (kings are never taken). */
export type TrayPiece = 'p' | 'n' | 'b' | 'r' | 'q';

/** Tray order: cheapest first, like Lichess and chess.com. */
export const TRAY_ORDER: readonly TrayPiece[] = ['p', 'n', 'b', 'r', 'q'];

export const PIECE_VALUES: Readonly<Record<TrayPiece, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** How many of each piece a side holds in its tray. */
export type TrayCounts = Record<TrayPiece, number>;

/** Each side's tray: `white` holds the black pieces White has taken, and the other way round. */
export type Trays = Record<Side, TrayCounts>;

export type TrayEvent =
  /** `by` took `piece` on `square` (for en passant, the square the taken pawn stood on). */
  | { kind: 'capture'; by: Side; piece: TrayPiece; square: string }
  /** `side` promoted on `square` (pawn from `from`) and got one of its own taken `piece`s back from the opponent's tray. */
  | { kind: 'return'; side: Side; piece: TrayPiece; square: string; from: string };

export interface CaptureSnapshot {
  trays: Trays;
  /** Material on the board, White minus Black (P 1, N 3, B 3, R 5, Q 9): positive when White leads. */
  lead: number;
  /** What the move into this position did to the trays; empty for the start. */
  events: TrayEvent[];
}

const emptyTray = (): TrayCounts => ({ p: 0, n: 0, b: 0, r: 0, q: 0 });
const FILES = 'abcdefgh';

/** Square name to board index: a8 = 0 … h1 = 63, the order FEN lists squares in. */
function indexOf(square: string): number {
  return (8 - Number(square[1])) * 8 + FILES.indexOf(square[0] ?? '');
}

function squareOf(index: number): string {
  return `${FILES[index % 8]}${8 - Math.floor(index / 8)}`;
}

/** The FEN's placement field as 64 cells, a8 first: 'P' white pawn, 'q' black queen, '' empty. */
function parseBoard(fen: string): string[] {
  const board: string[] = [];
  for (const ch of fen.split(' ')[0] ?? '') {
    if (ch === '/') continue;
    const gap = Number(ch);
    if (gap > 0) for (let i = 0; i < gap; i++) board.push('');
    else board.push(ch);
  }
  return board;
}

const isWhite = (piece: string) => piece === piece.toUpperCase();

function boardLead(board: readonly string[]): number {
  let lead = 0;
  for (const cell of board) {
    const value = PIECE_VALUES[cell.toLowerCase() as TrayPiece];
    if (value) lead += isWhite(cell) ? value : -value;
  }
  return lead;
}

/** Material on the board in `fen`, White minus Black. */
export function materialLead(fen: string): number {
  return boardLead(parseBoard(fen));
}

/**
 * Replays legal UCI `moves` from `initialFen` and fills each side's capture tray as over the board:
 * a capture (en passant too) puts the taken piece in the capturer's tray, and a promotion takes one of
 * the promoter's own pieces of that type back out of the opponent's tray when there is one (the queen
 * goes back on the board). Entry 0 is the start, entry i the position after move i.
 * Moves are trusted to be legal: the server checked them.
 */
export function captureTimeline(initialFen: string, moves: readonly string[]): CaptureSnapshot[] {
  const board = parseBoard(initialFen);
  const trays: Trays = { white: emptyTray(), black: emptyTray() };
  const snapshots: CaptureSnapshot[] = [{ trays: copy(trays), lead: boardLead(board), events: [] }];
  for (const uci of moves) {
    const from = indexOf(uci.slice(0, 2));
    const to = indexOf(uci.slice(2, 4));
    const piece = board[from] ?? '';
    const side: Side = isWhite(piece) ? 'white' : 'black';
    const kind = piece.toLowerCase();
    const events: TrayEvent[] = [];

    let takenAt = to;
    // A pawn moving sideways onto an empty square takes en passant: the pawn it passed stands beside it.
    if (kind === 'p' && from % 8 !== to % 8 && !board[to]) takenAt = from - (from % 8) + (to % 8);
    const taken = board[takenAt];
    if (taken) {
      const type = taken.toLowerCase() as TrayPiece;
      trays[side][type]++;
      events.push({ kind: 'capture', by: side, piece: type, square: squareOf(takenAt) });
      board[takenAt] = '';
    }

    board[from] = '';
    const promotion = uci[4] as TrayPiece | undefined;
    if (promotion) {
      board[to] = side === 'white' ? promotion.toUpperCase() : promotion;
      const spares = trays[side === 'white' ? 'black' : 'white'];
      if (spares[promotion] > 0) {
        spares[promotion]--;
        events.push({ kind: 'return', side, piece: promotion, square: squareOf(to), from: squareOf(from) });
      }
    } else {
      board[to] = piece;
    }
    // Castling: the king moved two files, so its rook jumps over it.
    if (kind === 'k' && Math.abs((from % 8) - (to % 8)) === 2) {
      const kingside = to % 8 > from % 8;
      const rookFrom = to - (to % 8) + (kingside ? 7 : 0);
      const rookTo = kingside ? to - 1 : to + 1;
      board[rookTo] = board[rookFrom] ?? '';
      board[rookFrom] = '';
    }
    snapshots.push({ trays: copy(trays), lead: boardLead(board), events });
  }
  return snapshots;
}

function copy(trays: Trays): Trays {
  return { white: { ...trays.white }, black: { ...trays.black } };
}
