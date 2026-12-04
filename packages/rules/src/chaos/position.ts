import { backRankOf, type ChaosConfig, shapeOf } from './config';
import { type ArmyId, depthOf, type Geometry, geometryOf, laneOf, squareAt } from './geometry';
import { kindOfLetter, PIECES, type Piece, type PieceKind, type PieceOwner } from './pieces';

/** Why an army left a free-for-all (or lost a duel by losing its king). */
export type OutReason = 'kingCaptured' | 'exploded' | 'stalemated' | 'resigned' | 'timeout' | 'abandoned';

/** Crazyhouse pocket: how many of each kind are ready to drop. */
export type Pocket = Partial<Record<PieceKind, number>>;

export interface ArmyState {
  id: ArmyId;
  /** Null while playing. A knocked-out free-for-all army's pieces are grey stones. */
  out: { reason: OutReason; ply: number } | null;
  /** Losing every king knocks this army out. False for the Horde and in Antichess, where the king is a normal piece. */
  royal: boolean;
  /** Rook squares this army may still castle with (Chess960 rules: king to lane 6 or 2). */
  castling: number[];
  pocket: Pocket;
  /** Checks given so far (Three-check counts them). */
  checks: number;
}

export interface EnPassant {
  /** The skipped square a capturing pawn lands on. */
  square: number;
  /** Where the double-stepped pawn stands. */
  pawn: number;
  army: ArmyId;
}

/** Everything move generation needs. Plain JSON; never mutated after creation. */
export interface Position {
  /** One cell per square (`width * height`); cut corners are always null. */
  board: (Piece | null)[];
  /** Every seated army, in turn order. */
  armies: ArmyState[];
  turn: ArmyId;
  /** Open only to the very next mover. */
  ep: EnPassant | null;
  /** Plies since the last capture or pawn (or draughts man) move. */
  halfmove: number;
  ply: number;
}

/** One army's start: `kind` at (lane, depth) in its own coordinates. Draft placements use the same shape. */
export interface Placed {
  lane: number;
  depth: number;
  kind: PieceKind;
}

export const armyState = (pos: Position, army: ArmyId): ArmyState => pos.armies.find((state) => state.id === army)!;

/** Armies still playing, in turn order. */
export const activeArmies = (pos: Position): ArmyId[] => pos.armies.filter((state) => !state.out).map((state) => state.id);

/** Horde: White's 36 pawns, as (lane, depth). */
function hordeLayout(): Placed[] {
  const placed: Placed[] = [];
  for (let depth = 0; depth < 4; depth++) for (let lane = 0; lane < 8; lane++) placed.push({ lane, depth, kind: 'p' });
  for (const lane of [1, 2, 5, 6]) placed.push({ lane, depth: 4, kind: 'p' });
  return placed;
}

/** The start army for a non-draft game: back rank, pawns, then the guest swaps. */
export function startArmy(config: ChaosConfig, army: ArmyId): Placed[] {
  if (config.variant === 'horde' && army === 'white') return hordeLayout();
  const placed: Placed[] = backRankOf(config).flatMap((kind, lane) => [
    { lane, depth: 0, kind },
    { lane, depth: 1, kind: 'p' as const },
  ]);
  for (const swap of config.swaps) {
    const spot = placed.find((p) => p.lane === swap.lane && p.depth === swap.depth);
    if (spot && spot.kind !== 'k') spot.kind = swap.kind;
  }
  return placed;
}

/**
 * Castling rights for an army whose king stands on its back rank: the outermost rook on each side
 * (Chess960 rules, which also cover the normal setup and drafted armies).
 */
export function initialCastling(board: readonly (Piece | null)[], geo: Geometry, army: ArmyId): number[] {
  const king = geo.squares.find((sq) => board[sq]?.army === army && board[sq]?.kind === 'k' && depthOf(army, sq) === 0);
  if (king === undefined) return [];
  const rooks = geo.squares
    .filter((sq) => board[sq]?.army === army && board[sq]?.kind === 'r' && depthOf(army, sq) === 0)
    .sort((a, b) => laneOf(army, a) - laneOf(army, b));
  const kingLane = laneOf(army, king);
  const left = rooks.find((sq) => laneOf(army, sq) < kingLane);
  const right = rooks.findLast((sq) => laneOf(army, sq) > kingLane);
  return [left, right].filter((sq) => sq !== undefined);
}

/** Builds the start position; draft games pass every army's placement. */
export function startPosition(config: ChaosConfig, placements?: Partial<Record<ArmyId, readonly Placed[]>>): Position {
  const geo = geometryOf(shapeOf(config));
  const board: (Piece | null)[] = Array.from({ length: geo.width * geo.height }, () => null);
  for (const army of config.armies) {
    const placed = config.draft ? placements?.[army] : startArmy(config, army);
    if (!placed) throw new Error(`Missing draft placement for ${army}.`);
    for (const { lane, depth, kind } of placed) {
      const square = squareAt(army, lane, depth);
      if (square < 0) throw new Error('Placement off the board.');
      board[square] = { army, kind };
    }
  }
  const armies = config.armies.map(
    (id): ArmyState => ({
      id,
      out: null,
      royal: config.variant !== 'antichess' && board.some((p) => p?.army === id && p.kind === 'k'),
      castling: config.variant === 'antichess' ? [] : initialCastling(board, geo, id),
      pocket: {},
      checks: 0,
    }),
  );
  return { board, armies, turn: config.armies[0]!, ep: null, halfmove: 0, ply: 0 };
}

// Board text: rows from the top, `/` between rows, runs of empty (or cut) squares as numbers, a piece
// as owner letter + kind letter (+ `~` when promoted), `?` for a square hidden by fog.

const OWNER_CODE: Readonly<Record<PieceOwner, string>> = {
  white: 'w',
  black: 'b',
  red: 'r',
  blue: 'u',
  yellow: 'y',
  green: 'g',
  grey: 'x',
};
const CODE_OWNER = Object.fromEntries(Object.entries(OWNER_CODE).map(([owner, code]) => [code, owner])) as Record<string, PieceOwner>;

/** A cell of a decoded board: a piece, an empty square, or a square hidden by fog. */
export type BoardCell = Piece | null | 'fog';

export function encodeBoard(geo: Geometry, cells: readonly BoardCell[]): string {
  const rows: string[] = [];
  for (let rank = geo.height - 1; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < geo.width; file++) {
      const cell = cells[rank * geo.width + file] ?? null;
      if (cell === null) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      row += cell === 'fog' ? '?' : OWNER_CODE[cell.army] + PIECES[cell.kind].letter + (cell.promoted ? '~' : '');
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return rows.join('/');
}

export function decodeBoard(geo: Geometry, text: string): BoardCell[] {
  const cells: BoardCell[] = Array.from({ length: geo.width * geo.height }, () => null);
  const rows = text.split('/');
  if (rows.length !== geo.height) throw new Error('Bad board text.');
  rows.forEach((row, i) => {
    const rank = geo.height - 1 - i;
    let file = 0;
    const tokens = row.match(/\d+|\?|[a-z][A-Z]~?/g) ?? [];
    if (tokens.join('') !== row) throw new Error('Bad board text.');
    for (const token of tokens) {
      if (/^\d/.test(token)) {
        file += Number(token);
        continue;
      }
      const square = rank * geo.width + file;
      if (file >= geo.width || !geo.playable[square]) throw new Error('Bad board text.');
      if (token === '?') cells[square] = 'fog';
      else {
        const army = CODE_OWNER[token[0]!];
        const kind = kindOfLetter(token[1]!);
        if (!army || !kind) throw new Error('Bad board text.');
        cells[square] = token.endsWith('~') ? { army, kind, promoted: true } : { army, kind };
      }
      file++;
    }
    if (file !== geo.width) throw new Error('Bad board text.');
  });
  return cells;
}

/** Identifies a position for repetition: pieces, side to move, castling, en passant, pockets and checks. */
export function positionKey(geo: Geometry, pos: Position): string {
  const armies = pos.armies.map((a) => {
    const pocket = Object.entries(a.pocket)
      .filter(([, n]) => n)
      .map(([kind, n]) => `${kind}${n}`)
      .join('');
    return `${a.out ? '-' : ''}${a.castling.join('.')}:${pocket}:${a.checks}`;
  });
  return `${encodeBoard(geo, pos.board)} ${pos.turn} ${pos.ep?.square ?? '-'} ${armies.join(' ')}`;
}

export const kingSquares = (geo: Geometry, board: readonly (Piece | null)[], army: ArmyId): number[] =>
  geo.squares.filter((sq) => board[sq]?.army === army && board[sq]?.kind === 'k');
