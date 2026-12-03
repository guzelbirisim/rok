import { Chess, DEFAULT_POSITION, type Move } from 'chess.js';

export const START_FEN = DEFAULT_POSITION;

export type Side = 'white' | 'black';
export type Outcome = {
  result: '1-0' | '0-1' | '1/2-1/2';
  termination: 'checkmate' | 'stalemate' | 'insufficient' | 'threefold' | 'fifty-move';
};

export interface MoveInput {
  from: string;
  to: string;
  promotion?: string;
}

export function uciToMove(uci: string): MoveInput {
  const move: MoveInput = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
  if (uci.length > 4) move.promotion = uci.slice(4, 5);
  return move;
}

export function moveToUci(move: Pick<Move, 'from' | 'to' | 'promotion'> | MoveInput): string {
  return move.from + move.to + (move.promotion ?? '');
}

export function sideOf(turn: 'w' | 'b'): Side {
  return turn === 'w' ? 'white' : 'black';
}

export function otherSide(side: Side): Side {
  return side === 'white' ? 'black' : 'white';
}

export interface ReplayStep {
  uci: string;
  san: string;
  /** FEN after the move. */
  fen: string;
  from: string;
  to: string;
  side: Side;
  captured: boolean;
  check: boolean;
}

/** Plays `moves` from `initialFen`. Throws on the first illegal move. */
export function replayMoves(initialFen: string, moves: readonly string[]): { steps: ReplayStep[]; chess: Chess } {
  const chess = new Chess(initialFen);
  const steps: ReplayStep[] = [];
  for (const uci of moves) {
    const m = chess.move(uciToMove(uci));
    steps.push({
      uci,
      san: m.san,
      fen: m.after,
      from: m.from,
      to: m.to,
      side: sideOf(m.color),
      captured: m.isCapture(),
      check: chess.inCheck(),
    });
  }
  return { steps, chess };
}

/** Result decided by the position itself (mate, stalemate, automatic draws), or null while play continues. */
export function positionOutcome(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) return { result: chess.turn() === 'w' ? '0-1' : '1-0', termination: 'checkmate' };
  if (chess.isStalemate()) return { result: '1/2-1/2', termination: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { result: '1/2-1/2', termination: 'insufficient' };
  if (chess.isThreefoldRepetition()) return { result: '1/2-1/2', termination: 'threefold' };
  if (chess.isDrawByFiftyMoves()) return { result: '1/2-1/2', termination: 'fifty-move' };
  return null;
}

/**
 * Whether `side` could still deliver mate in some legal continuation, the test behind "running
 * out of time loses unless the opponent can't mate". Pawns, rooks, queens or two minor pieces can.
 * A single minor piece can only mate with help from an enemy piece that hems in its own king
 * (K+N vs K+P), so it counts when the other side has anything besides its king.
 */
export function hasMatingMaterial(chess: Chess, side: Side): boolean {
  const mine = side === 'white' ? 'w' : 'b';
  let minors = 0;
  let opponentHasPieces = false;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.type === 'k') continue;
      if (sq.color !== mine) {
        opponentHasPieces = true;
        continue;
      }
      if (sq.type === 'p' || sq.type === 'r' || sq.type === 'q') return true;
      minors++;
    }
  }
  return minors >= 2 || (minors === 1 && opponentHasPieces);
}

export interface PgnInput {
  initialFen: string;
  moves: readonly string[];
  headers: Record<string, string>;
}

export function toPgn({ initialFen, moves, headers }: PgnInput): string {
  const chess = new Chess(initialFen);
  for (const [k, v] of Object.entries(headers)) chess.setHeader(k, v);
  if (initialFen !== START_FEN) {
    chess.setHeader('SetUp', '1');
    chess.setHeader('FEN', initialFen);
  }
  for (const uci of moves) chess.move(uciToMove(uci));
  return chess.pgn();
}

export interface ParsedPgn {
  initialFen: string;
  moves: string[];
  result: '1-0' | '0-1' | '1/2-1/2' | null;
  headers: Record<string, string>;
  fen: string;
}

/** Parses a single-game PGN. Throws if it is invalid or contains an illegal move. */
export function parsePgn(pgn: string): ParsedPgn {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders();
  const history = chess.history({ verbose: true });
  const r = headers.Result;
  return {
    // The position before the first move is the real start; header lookups are case-sensitive
    // while chess.js accepts any case for the FEN tag.
    initialFen: history[0]?.before ?? chess.fen(),
    moves: history.map(moveToUci),
    result: r === '1-0' || r === '0-1' || r === '1/2-1/2' ? r : null,
    headers,
    fen: chess.fen(),
  };
}
