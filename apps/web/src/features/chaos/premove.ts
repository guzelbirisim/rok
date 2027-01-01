import {
  type ArmyId,
  type BoardCell,
  type ChaosConfig,
  type ChaosMove,
  type ChaosView,
  moveId,
  type Piece,
  type Pocket,
  type Position,
  pseudoMoves,
  rulesOf,
  type ViewMove,
} from '@rok/rules/chaos';
import { applyLocally, PROMOTION_ORDER } from './moveInput';

/**
 * Chaos premoves: while another army moves, a player can queue moves. Like Classic's (`boards/premove`),
 * a piece may be premoved wherever it could ever go, whatever stands in the way now: the next moves may
 * clear the path or bring a piece to take. The real check happens when it's played.
 */

/** The board as if `army`'s queued premoves had all been played. One whose piece is gone is skipped. */
export function premovedCells(cells: readonly BoardCell[], queue: readonly ViewMove[], army: ArmyId): readonly BoardCell[] {
  let next = cells;
  for (const move of queue) {
    const piece = next[move.from];
    if (move.drop || (piece && piece !== 'fog' && piece.army === army)) next = applyLocally(next, move, army);
  }
  return next;
}

/** What's left in a pocket once the queued drops are out of it. */
export function pocketAfter(pocket: Pocket, queue: readonly ViewMove[]): Pocket {
  const left = { ...pocket };
  for (const { drop } of queue) if (drop) left[drop] = Math.max(0, (left[drop] ?? 0) - 1);
  return left;
}

/**
 * Every move `army` could queue on `cells`: its moves on the board as it is (captures, drops, castling
 * aside), each piece's reach on an empty board, and its captures with enemies everywhere.
 * Promotions offer only the strongest piece, like Classic premoves' queen.
 */
export function premoveCandidates(
  config: ChaosConfig,
  view: Pick<ChaosView, 'armies' | 'ply'>,
  cells: readonly BoardCell[],
  army: ArmyId,
): ViewMove[] {
  const r = rulesOf(config);
  const board = cells.map((cell) => (cell && cell !== 'fog' ? cell : null));
  const enemy = view.armies.find((a) => a.id !== army && !a.out)?.id;
  const position = (on: (Piece | null)[]): Position => ({
    board: on,
    armies: view.armies.map((a) => ({ id: a.id, out: null, royal: false, castling: [], pocket: a.pocket ?? {}, checks: a.checks })),
    turn: army,
    ep: null,
    halfmove: 0,
    ply: view.ply,
  });
  const found: ChaosMove[] = pseudoMoves(r, position(board), army, true);
  board.forEach((piece, square) => {
    if (piece?.army !== army) return;
    const alone = board.map((_, sq) => (sq === square ? piece : null));
    found.push(...pseudoMoves(r, position(alone), army, false));
    if (!enemy) return;
    const surrounded = board.map((_, sq) => (sq === square ? piece : r.geo.playable[sq] ? ({ army: enemy, kind: 'p' } as Piece) : null));
    found.push(...pseudoMoves(r, position(surrounded), army, false));
  });

  const byId = new Map<string, ViewMove>();
  for (const move of found) {
    // Only where the piece lands matters for a premove: keep one move per square, captures or not.
    const plain: ChaosMove = {
      from: move.from,
      to: move.to,
      ...(move.drop && { drop: move.drop }),
      ...(move.promotion && { promotion: move.promotion }),
    };
    const id = moveId(config, plain);
    if (!byId.has(id)) byId.set(id, { ...plain, id, ...(board[move.to] && board[move.to]!.army !== army && { captures: [move.to] }) });
  }
  return strongestPromotions([...byId.values()]);
}

function strongestPromotions(moves: ViewMove[]): ViewMove[] {
  const rank = (m: ViewMove) => (m.promotion ? PROMOTION_ORDER.indexOf(m.promotion) : -1);
  const best = new Map<string, number>();
  for (const m of moves) if (m.promotion) best.set(`${m.from}-${m.to}`, Math.min(best.get(`${m.from}-${m.to}`) ?? Infinity, rank(m)));
  return moves.filter((m) => !m.promotion || rank(m) === best.get(`${m.from}-${m.to}`));
}

/**
 * The legal move a queued premove becomes once it's the player's turn: the same landing from the same
 * square (or the same drop), with the queued promotion when there is one. Null when it's no longer legal.
 */
export function matchPremove(premove: ViewMove, legal: readonly ViewMove[]): ViewMove | null {
  const same = legal.filter(
    (m) => m.to === premove.to && (premove.drop ? m.drop === premove.drop : !m.drop && m.from === premove.from && !m.castle),
  );
  return same.find((m) => m.promotion === premove.promotion) ?? same.find((m) => !m.path) ?? same[0] ?? null;
}
