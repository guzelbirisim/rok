import { Chess } from 'chess.js';
import { uciToMove } from '../standard';
import {
  blackKingMoves,
  type EndgameTables,
  legalPosition,
  type TableMaterial,
  tableDistance,
  tableIndex,
  whiteKingMoves,
  whitePieceMoves,
} from './tables';

/** A 3-piece position in table terms: the strong side is White, `flipped` when it really is Black. */
export interface EndgamePosition {
  material: TableMaterial;
  blackToMove: boolean;
  wk: number;
  piece: number;
  bk: number;
  flipped: boolean;
}

export type EndgameOutcome = 'win' | 'draw' | 'loss';

export interface EndgameProbe {
  material: TableMaterial;
  /** For the side to move. */
  outcome: EndgameOutcome;
  /** Plies to mate (KQK, KRK) or to a safe promotion (KPK); null in a draw. */
  plies: number | null;
}

export interface ScoredEndgameMove {
  uci: string;
  /** For the side making the move, with best play after it. */
  outcome: EndgameOutcome;
  /** Plies to the end, this move included; null in a draw. */
  plies: number | null;
  /** The move takes the lone piece (only the weak king can). */
  capture: boolean;
}

const FILES = 'abcdefgh';
const squareName = (sq: number, flipped: boolean) => {
  const s = flipped ? sq ^ 56 : sq;
  return `${FILES[s & 7]}${(s >> 3) + 1}`;
};
const PIECE_MATERIAL: Record<string, TableMaterial> = { q: 'KQK', r: 'KRK', p: 'KPK' };

/** Reads a FEN with two kings and one queen, rook or pawn; null for anything else. */
export function readEndgameFen(fen: string): EndgamePosition | null {
  const [placement, turn] = fen.trim().split(/\s+/);
  if (!placement || (turn !== 'w' && turn !== 'b')) return null;
  const rows = placement.split('/');
  if (rows.length !== 8) return null;
  let wk = -1;
  let bk = -1;
  let piece = -1;
  let pieceChar = '';
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r] as string) {
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
        continue;
      }
      const sq = (7 - r) * 8 + f++;
      if (ch === 'K' && wk < 0) wk = sq;
      else if (ch === 'k' && bk < 0) bk = sq;
      else if (piece < 0 && 'QRPqrp'.includes(ch)) {
        piece = sq;
        pieceChar = ch;
      } else return null;
    }
    if (f !== 8) return null;
  }
  if (wk < 0 || bk < 0 || piece < 0) return null;
  const material = PIECE_MATERIAL[pieceChar.toLowerCase()] as TableMaterial;
  const flipped = pieceChar === pieceChar.toLowerCase();
  const pos = flipped
    ? { material, blackToMove: turn === 'w', wk: bk ^ 56, piece: piece ^ 56, bk: wk ^ 56, flipped }
    : { material, blackToMove: turn === 'b', wk, piece, bk, flipped };
  return legalPosition(material, pos.blackToMove, pos.wk, pos.piece, pos.bk) ? pos : null;
}

/** The exact result for the side to move; null when `fen` isn't a legal 3-piece table position. */
export function probeEndgame(tables: EndgameTables, fen: string): EndgameProbe | null {
  const p = readEndgameFen(fen);
  if (!p) return null;
  const plies = tableDistance(tables[p.material], tableIndex(p.blackToMove, p.wk, p.piece, p.bk));
  const outcome: EndgameOutcome = plies === null ? 'draw' : p.blackToMove ? 'loss' : 'win';
  return { material: p.material, outcome, plies };
}

/** Every legal move with its exact result for the mover; null when `fen` isn't a table position. */
export function scoreEndgameMoves(tables: EndgameTables, fen: string): ScoredEndgameMove[] | null {
  const p = readEndgameFen(fen);
  if (!p) return null;
  const { material: m, wk, piece, bk, flipped } = p;
  const table = tables[m];
  const out: ScoredEndgameMove[] = [];
  const add = (from: number, to: number, child: number | null, capture = false) => {
    const d = child === null ? null : tableDistance(table, child);
    out.push({
      uci: `${squareName(from, flipped)}${squareName(to, flipped)}`,
      outcome: d === null ? 'draw' : p.blackToMove ? 'loss' : 'win',
      plies: d === null ? null : d + 1,
      capture,
    });
  };

  if (p.blackToMove) {
    for (const to of blackKingMoves(m, wk, piece, bk))
      if (to === piece) add(bk, to, null, true);
      else add(bk, to, tableIndex(false, wk, piece, to));
    return out;
  }
  for (const to of whiteKingMoves(wk, piece, bk)) add(wk, to, tableIndex(true, to, piece, bk));
  for (const to of whitePieceMoves(m, wk, piece, bk)) {
    if (m !== 'KPK' || to < 56) {
      add(piece, to, tableIndex(true, wk, to, bk));
      continue;
    }
    // A promotion ends KPK: it wins (in this one ply) when the new piece's table still says so.
    const child = tableIndex(true, wk, to, bk);
    for (const [letter, t] of [
      ['q', tables.KQK],
      ['r', tables.KRK],
    ] as const) {
      const won = tableDistance(t, child) !== null;
      out.push({
        uci: `${squareName(piece, flipped)}${squareName(to, flipped)}${letter}`,
        outcome: won ? 'win' : 'draw',
        plies: won ? 1 : null,
        capture: false,
      });
    }
    for (const letter of ['b', 'n'])
      out.push({ uci: `${squareName(piece, flipped)}${squareName(to, flipped)}${letter}`, outcome: 'draw', plies: null, capture: false });
  }
  return out;
}

const RANK: Record<EndgameOutcome, number> = { win: 0, draw: 1, loss: 2 };

/**
 * Perfect play from a list of scored moves: the fastest win, else a draw (a capture first, so a defender
 * takes the pawn when it can), else the longest defense. Ties keep the list order.
 */
export function bestEndgameMove(moves: readonly ScoredEndgameMove[]): ScoredEndgameMove | null {
  let best: ScoredEndgameMove | null = null;
  for (const m of moves) {
    if (!best) {
      best = m;
      continue;
    }
    const byOutcome = RANK[m.outcome] - RANK[best.outcome];
    if (byOutcome < 0) best = m;
    else if (byOutcome === 0) {
      if (m.outcome === 'win' && (m.plies ?? 0) < (best.plies ?? 0)) best = m;
      else if (m.outcome === 'loss' && (m.plies ?? 0) > (best.plies ?? 0)) best = m;
      else if (m.outcome === 'draw' && m.capture && !best.capture) best = m;
    }
  }
  return best;
}

/**
 * The bot's move: perfect play, and in a drawn position with the extra piece, the draw that leaves the
 * defender the most losing replies, so a careless defense still gets punished.
 */
export function botEndgameMove(tables: EndgameTables, fen: string): ScoredEndgameMove | null {
  const moves = scoreEndgameMoves(tables, fen);
  if (!moves) return null;
  const best = bestEndgameMove(moves);
  if (best?.outcome !== 'draw' || readEndgameFen(fen)?.blackToMove !== false) return best;
  let pick = best;
  let pressure = -1;
  for (const m of moves) {
    if (m.outcome !== 'draw' || m.uci.length > 4) continue;
    const replies = scoreEndgameMoves(tables, new Chess(fen).move(uciToMove(m.uci)).after) ?? [];
    const losing = replies.length ? replies.filter((r) => r.outcome === 'loss').length / replies.length : 0;
    if (losing > pressure) {
      pressure = losing;
      pick = m;
    }
  }
  return pick;
}
