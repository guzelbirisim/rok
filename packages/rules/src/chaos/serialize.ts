import { type ChaosConfig, type ChaosVariant, shapeOf } from './config';
import type { ChaosGame } from './game';
import { BOARD_8, DUEL_ARMIES, parseSquare, squareName } from './geometry';
import { rulesOf } from './moves';
import { kindOfLetter, PIECE_KINDS, PIECES, type Piece } from './pieces';
import { type ArmyState, decodeBoard, encodeBoard, initialCastling, type Position, positionKey } from './position';

/** The stored form of a game: like `ChaosGame` but with the board as compact text. */
interface Stored extends Omit<ChaosGame, 'position'> {
  position: Omit<Position, 'board'> & { board: string };
}

/** A compact JSON string for the database. `deserialize` reads it back. */
export function serialize(game: ChaosGame): string {
  const geo = rulesOf(game.config).geo;
  const stored: Stored = { ...game, position: { ...game.position, board: encodeBoard(geo, game.position.board) } };
  return JSON.stringify(stored);
}

export function deserialize(text: string): ChaosGame {
  const stored = JSON.parse(text) as Stored;
  if (stored?.v !== 1 || typeof stored.position?.board !== 'string') throw new Error('Not a saved Chaos game.');
  const cells = decodeBoard(rulesOf(stored.config).geo, stored.position.board);
  if (cells.includes('fog')) throw new Error('A saved game can not contain fog.');
  return { ...stored, position: { ...stored.position, board: cells as (Piece | null)[] } };
}

/**
 * Loads an 8x8 duel from FEN, for tests and analysis. Accepts guest letters (A C W M D), promoted
 * pieces (`Q~`), Crazyhouse pockets in brackets (`[Qn]`), Shredder/X-FEN castling (`HAha`), and
 * Three-check counters as remaining checks (`3+3`), the way chessops writes them. Chess960 loads
 * like any position (castling rules are always Chess960's); its config has no start number.
 */
export function fromFen(fen: string, mutators: { variant?: ChaosVariant; fog?: boolean } = {}): ChaosGame {
  const geo = BOARD_8;
  const parts = fen.trim().split(/\s+/);
  const [placement = '', turnPart = 'w', castlingPart = '-', epPart = '-'] = parts;
  let rest = parts.slice(4);
  let remaining: [number, number] | null = null;
  if (rest[0]?.includes('+')) {
    const [w, b] = rest[0].split('+').map(Number);
    remaining = [w!, b!];
    rest = rest.slice(1);
  }
  const [boardPart, pocketPart] = /^([^[]*)(?:\[(.*)\])?$/.exec(placement)?.slice(1) ?? [];
  const board: (Piece | null)[] = Array.from({ length: 64 }, () => null);
  const rows = (boardPart ?? '').split('/');
  if (rows.length !== 8) throw new Error('Bad FEN board.');
  let guests = false;
  rows.forEach((row, i) => {
    let file = 0;
    for (const token of row.match(/\d|[a-zA-Z]~?/g) ?? []) {
      if (/\d/.test(token)) {
        file += Number(token);
        continue;
      }
      const kind = kindOfLetter(token[0]!);
      if (!kind || file > 7) throw new Error('Bad FEN board.');
      guests ||= PIECES[kind].guest;
      const army = token[0] === token[0]!.toUpperCase() ? 'white' : 'black';
      board[(7 - i) * 8 + file] = token.endsWith('~') ? { army, kind, promoted: true } : { army, kind };
      file++;
    }
  });
  const variant = mutators.variant ?? 'standard';
  const config: ChaosConfig = {
    variant,
    guests,
    fog: mutators.fog ?? false,
    draft: false,
    format: 'duel',
    armies: [...DUEL_ARMIES],
    swaps: [],
    chess960: null,
  };
  const pockets = { white: {}, black: {} } as Record<'white' | 'black', ArmyState['pocket']>;
  for (const letter of pocketPart ?? '') {
    const kind = kindOfLetter(letter);
    if (!kind) throw new Error('Bad FEN pocket.');
    const pocket = pockets[letter === letter.toUpperCase() ? 'white' : 'black'];
    pocket[kind] = (pocket[kind] ?? 0) + 1;
  }
  const castling = { white: [] as number[], black: [] as number[] };
  if (variant !== 'antichess') {
    for (const c of castlingPart === '-' ? '' : castlingPart) {
      const army = c === c.toUpperCase() ? 'white' : 'black';
      const rank = army === 'white' ? 0 : 7;
      const lower = c.toLowerCase();
      let square: number;
      if (lower === 'k' || lower === 'q') {
        // The outermost rook or king on that side, as chessops reads it.
        const backRank = [0, 1, 2, 3, 4, 5, 6, 7]
          .map((f) => rank * 8 + f)
          .filter((sq) => board[sq]?.army === army && (board[sq]?.kind === 'r' || board[sq]?.kind === 'k'));
        const candidate = lower === 'k' ? backRank[backRank.length - 1] : backRank[0];
        square = candidate !== undefined && board[candidate]?.kind === 'r' ? candidate : rank * 8 + (lower === 'k' ? 7 : 0);
      } else square = rank * 8 + (lower.charCodeAt(0) - 97);
      castling[army].push(square);
    }
    for (const army of DUEL_ARMIES as ('white' | 'black')[]) {
      // Keep only the outermost listed rook on each side of the king (Chess960 rules).
      const possible = initialCastling(
        board.map((p, sq) => (p?.kind === 'r' && !castling[army].includes(sq) ? null : p)),
        geo,
        army,
      );
      castling[army] = possible;
    }
  }
  const turn = turnPart === 'b' ? 'black' : 'white';
  const epSquare = epPart === '-' ? null : parseSquare(geo, epPart);
  const epPawn = epSquare === null ? -1 : epSquare + (turn === 'white' ? -8 : 8);
  const ep =
    epSquare !== null &&
    board[epPawn]?.kind === 'p' &&
    board[epPawn]?.army !== turn &&
    !board[epSquare] &&
    !board[epSquare + (turn === 'white' ? 8 : -8)]
      ? { square: epSquare, pawn: epPawn, army: turn === 'white' ? ('black' as const) : ('white' as const) }
      : null;
  const halfmove = Number(rest[0] ?? 0);
  const fullmove = Number(rest[1] ?? 1);
  const armies: ArmyState[] = (['white', 'black'] as const).map((id, i) => ({
    id,
    out: null,
    royal: variant !== 'antichess' && board.some((p) => p?.army === id && p.kind === 'k'),
    castling: castling[id],
    pocket: pockets[id],
    checks: remaining ? 3 - remaining[i]! : 0,
  }));
  const position: Position = { board, armies, turn, ep, halfmove, ply: (fullmove - 1) * 2 + (turn === 'black' ? 1 : 0) };
  return { v: 1, config, position, history: [], keys: [positionKey(geo, position)], outcome: null };
}

/** FEN of an 8x8 duel, with the same extensions `fromFen` reads (castling as Shredder letters). */
export function toFen(game: ChaosGame): string {
  if (shapeOf(game.config) !== '8x8') throw new Error('FEN covers the 8x8 board only.');
  const pos = game.position;
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const p = pos.board[rank * 8 + file];
      if (!p) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      const letter = PIECES[p.kind].letter;
      row += (p.army === 'white' ? letter : letter.toLowerCase()) + (p.promoted ? '~' : '');
    }
    rows.push(row + (empty || ''));
  }
  const [white, black] = pos.armies as [ArmyState, ArmyState];
  const pocketText = (state: ArmyState, upper: boolean) =>
    PIECE_KINDS.map((kind) => {
      const letter = upper ? PIECES[kind].letter : PIECES[kind].letter.toLowerCase();
      return letter.repeat(state.pocket[kind] ?? 0);
    }).join('');
  const pockets = game.config.variant === 'crazyhouse' ? `[${pocketText(white, true)}${pocketText(black, false)}]` : '';
  // X-FEN: K/Q when the rook is the outermost on its side of the king, else its file (Chess960).
  const rights = (state: ArmyState, upper: boolean) => {
    const king = pos.board.findIndex((p) => p?.army === state.id && p.kind === 'k');
    return [...state.castling]
      .sort((a, b) => b - a)
      .map((sq) => {
        const h = sq > king;
        const shadowed = pos.board.some((p, s) => p?.army === state.id && p.kind === 'r' && s >> 3 === sq >> 3 && (h ? s > sq : s < sq));
        const letter = shadowed ? squareName(BOARD_8, sq)[0]! : h ? 'k' : 'q';
        return upper ? letter.toUpperCase() : letter;
      })
      .join('');
  };
  const castling = rights(white, true) + rights(black, false) || '-';
  const checks = game.config.variant === 'threeCheck' ? [`${3 - white.checks}+${3 - black.checks}`] : [];
  return [
    rows.join('/') + pockets,
    pos.turn === 'white' ? 'w' : 'b',
    castling,
    pos.ep ? squareName(BOARD_8, pos.ep.square) : '-',
    ...checks,
    pos.halfmove,
    Math.floor(pos.ply / 2) + 1,
  ].join(' ');
}
