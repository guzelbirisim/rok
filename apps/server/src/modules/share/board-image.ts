import { renderAsync } from '@resvg/resvg-js';
import { replayMoves, type Side, uciToMove } from '@rok/rules';
import { PIECE_SVGS } from './pieces';

const SQUARE = 60;
export const BOARD_PX = SQUARE * 8;

// Same palette as the in-app board's default theme (Grape candy).
const LIGHT = '#f1ecff';
const DARK = '#9c87f0';
const LAST_MOVE = '#b8ff3c';
const rect = (x: number, y: number, fill: string) => `<rect x="${x}" y="${y}" width="${SQUARE}" height="${SQUARE}" ${fill}/>`;

export interface BoardImageOptions {
  initialFen: string;
  /** UCI moves played from `initialFen`; the last one is highlighted. */
  moves: readonly string[];
  orientation?: Side;
}

/** Top-left corner of a square ("e4") in board pixels. */
function corner(square: string, orientation: Side): { x: number; y: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return orientation === 'white' ? { x: file * SQUARE, y: (8 - rank) * SQUARE } : { x: (7 - file) * SQUARE, y: (rank - 1) * SQUARE };
}

/** SVG of the position after `moves`. Throws on an illegal move. */
export function boardSvg({ initialFen, moves, orientation = 'white' }: BoardImageOptions): string {
  const { chess } = replayMoves(initialFen, moves);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BOARD_PX}" height="${BOARD_PX}" viewBox="0 0 ${BOARD_PX} ${BOARD_PX}">`,
    '<defs><radialGradient id="check" r="0.71"><stop offset="0" stop-color="#ed4245" stop-opacity="0.95"/>' +
      '<stop offset="0.45" stop-color="#ed4245" stop-opacity="0.5"/><stop offset="0.75" stop-color="#ed4245" stop-opacity="0"/></radialGradient></defs>',
    `<rect width="${BOARD_PX}" height="${BOARD_PX}" fill="${LIGHT}"/>`,
  ];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      if ((row + col) % 2 === 1) parts.push(rect(col * SQUARE, row * SQUARE, `fill="${DARK}"`));
    }
  }
  const lastMove = moves.at(-1);
  if (lastMove) {
    const { from, to } = uciToMove(lastMove);
    for (const sq of [from, to]) {
      const { x, y } = corner(sq, orientation);
      parts.push(rect(x, y, `fill="${LAST_MOVE}" fill-opacity="0.62"`));
    }
  }
  if (chess.inCheck()) {
    const [king] = chess.findPiece({ type: 'k', color: chess.turn() });
    if (king) {
      const { x, y } = corner(king, orientation);
      parts.push(rect(x, y, 'fill="url(#check)"'));
    }
  }
  for (const rank of chess.board()) {
    for (const piece of rank) {
      if (!piece) continue;
      const { x, y } = corner(piece.square, orientation);
      const art = PIECE_SVGS[piece.color + piece.type.toUpperCase()];
      parts.push(`<svg x="${x}" y="${y}" width="${SQUARE}" height="${SQUARE}" viewBox="0 0 45 45">${art}</svg>`);
    }
  }
  parts.push('</svg>');
  return parts.join('');
}

/** PNG of a board position (no text, so no fonts needed). */
export async function boardPng(opts: BoardImageOptions): Promise<Buffer> {
  const image = await renderAsync(boardSvg(opts), { font: { loadSystemFonts: false }, fitTo: { mode: 'original' } });
  return image.asPng();
}
