/**
 * The FEN after dropping `piece` (FEN letter: uppercase white, lowercase black) on an empty `square`.
 * Used to show a drop before the server confirms it; legality is the server's job.
 */
export function fenAfterDrop(fen: string, piece: string, square: string): string {
  const [placement = '', turn = 'w', castling = '-', , halfmoves = '0', fullmoves = '1'] = fen.split(' ');
  const rows = placement.split('/').map((row) => [...row.replace(/\d/g, (n) => '.'.repeat(Number(n)))]);
  const file = square.charCodeAt(0) - 97;
  const row = rows[8 - Number(square[1])];
  if (row) row[file] = piece;
  const board = rows.map((r) => r.join('').replace(/\.+/g, (gap) => String(gap.length))).join('/');
  const pawn = piece.toLowerCase() === 'p';
  return [
    board,
    turn === 'w' ? 'b' : 'w',
    castling,
    '-',
    pawn ? 0 : Number(halfmoves) + 1,
    turn === 'b' ? Number(fullmoves) + 1 : Number(fullmoves),
  ].join(' ');
}
