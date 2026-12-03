import type { CSSProperties } from 'react';
import { defaultPieces, type PieceRenderObject } from 'react-chessboard';
import { type PieceSet, useSettings } from '@/stores/settings';

/** Squares smaller than this (px) draw the classic set: Chessnut's thin lines get hard to read. */
export const MIN_CHESSNUT_SQUARE = 30;

/** Piece keys as react-chessboard names them: color then role, e.g. "wK", "bN". */
export type PieceKey = `${'w' | 'b'}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`;

// Bundled as separate asset files (URLs, never inlined), so they stay out of the JS.
const URLS = import.meta.glob<string>('../assets/pieces/chessnut/*.svg', { eager: true, query: '?no-inline', import: 'default' });
const chessnutUrl = (key: string) => URLS[`../assets/pieces/chessnut/${key}.svg`];

const IMG_STYLE: CSSProperties = { display: 'block', width: '100%', height: '100%', filter: 'drop-shadow(0 2px 0 rgb(11 5 32 / 0.35))' };

/** Chessnut pieces by Alexis Luengas (Apache 2.0, see assets/CREDITS.md), in react-chessboard's `pieces` shape. */
export const CHESSNUT_PIECES: PieceRenderObject = Object.fromEntries(
  Object.keys(defaultPieces).map((key) => [
    key,
    (props?: { svgStyle?: CSSProperties }) => (
      <img src={chessnutUrl(key)} alt="" draggable={false} style={{ ...IMG_STYLE, ...props?.svgStyle }} />
    ),
  ]),
);

export const PIECE_SETS_ART: Record<PieceSet, PieceRenderObject> = { chessnut: CHESSNUT_PIECES, classic: defaultPieces };

/** The piece art picked in Settings. Pass `squarePx` where pieces can get small to fall back to classic. */
export function usePieces(squarePx?: number): PieceRenderObject {
  const set = useSettings((s) => s.pieceSet);
  if (squarePx !== undefined && squarePx > 0 && squarePx < MIN_CHESSNUT_SQUARE) return defaultPieces;
  return PIECE_SETS_ART[set];
}
