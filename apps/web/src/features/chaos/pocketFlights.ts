import { type ArmyId, type BoardCell, type Piece, type PieceKind, type Pocket, pocketKind } from '@rok/rules/chaos';

/** One position as the pockets see it: the board and every army's pocket (null when fog hides it). */
export interface PocketSnapshot {
  cells: readonly BoardCell[];
  pockets: ReadonlyMap<ArmyId, Pocket | null>;
}

/** A captured piece on its way into a pocket: it leaves `from` as `piece` and lands as `kind` of `owner`. */
export interface PocketFlight {
  id: string;
  owner: ArmyId;
  kind: PieceKind;
  /** The square it was captured on. */
  from: number;
  /** The piece as it stood on the board, in its old colors. */
  piece: Piece;
}

const pieceAt = (cells: readonly BoardCell[], square: number): Piece | null => {
  const cell = cells[square];
  return cell && cell !== 'fog' ? cell : null;
};

/**
 * Crazyhouse captures between two positions one move apart: each piece an army's pocket gained,
 * matched to the enemy piece that left the board (`lastTo` first, where a normal capture lands).
 * A gain with no piece to match (hidden by fog) has no flight. `key` makes the ids unique per move.
 */
export function pocketFlights(before: PocketSnapshot, after: PocketSnapshot, lastTo: number | null, key: string | number): PocketFlight[] {
  const flights: PocketFlight[] = [];
  for (const [owner, pocket] of after.pockets) {
    const old = before.pockets.get(owner);
    if (!pocket || !old) continue;
    // Enemy pieces that are gone from their square, the landing square first.
    const gone: { square: number; piece: Piece }[] = [];
    for (let square = 0; square < before.cells.length; square++) {
      const was = pieceAt(before.cells, square);
      if (!was || was.army === owner) continue;
      const now = pieceAt(after.cells, square);
      if (now && now.army === was.army && now.kind === was.kind) continue;
      if (square === lastTo) gone.unshift({ square, piece: was });
      else gone.push({ square, piece: was });
    }
    for (const kind of Object.keys(pocket) as PieceKind[]) {
      const gained = (pocket[kind] ?? 0) - (old[kind] ?? 0);
      for (let n = 0; n < gained; n++) {
        const match = gone.findIndex((g) => pocketKind(g.piece) === kind);
        if (match < 0) break;
        const { square, piece } = gone.splice(match, 1)[0]!;
        flights.push({ id: `${key}:${owner}:${kind}:${n}`, owner, kind, from: square, piece });
      }
    }
  }
  return flights;
}

/** A pocket minus the pieces still flying into it, so a slot fills when its piece lands. */
export function landedPocket(pocket: Pocket, owner: ArmyId, flying: readonly PocketFlight[]): Pocket {
  if (!flying.some((f) => f.owner === owner)) return pocket;
  const shown: Pocket = { ...pocket };
  for (const f of flying) if (f.owner === owner) shown[f.kind] = Math.max(0, (shown[f.kind] ?? 0) - 1);
  return shown;
}

/** Pieces in a pocket. */
export const pocketSize = (pocket: Pocket | null | undefined): number =>
  pocket ? Object.values(pocket).reduce((sum, n) => sum + (n ?? 0), 0) : 0;
