import { Chess } from 'chess.js';
import { useMemo, useState } from 'react';

/** The position after ply `index` (-1 = the start), replayed from UCI moves. */
export function positionAt(
  initialFen: string,
  moves: readonly { uci: string }[],
  index: number,
): { fen: string; lastMove: { from: string; to: string } | null } {
  const chess = new Chess(initialFen);
  for (let i = 0; i <= index; i++) chess.move(moves[i]!.uci);
  const last = moves[index]?.uci;
  return { fen: chess.fen(), lastMove: last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null };
}

/** A looked-at move, and how many moves the game had when it was picked. */
interface Picked {
  index: number;
  count: number;
}

/** The newest move is live. With snapBack, any move or takeback also ends the preview. */
export function keepSelection(picked: Picked | null, count: number, snapBack: boolean): Picked | null {
  if (!picked || picked.index >= count - 1) return null;
  return snapBack && picked.count !== count ? null : picked;
}

export interface MoveViewer {
  /** The earlier move shown (-1 = start position); null = live. */
  viewing: number | null;
  /** The move to highlight in the list: `viewing`, or the newest when live. */
  current: number;
  last: number;
  select(index: number): void;
  backToLive(): void;
}

/** Lets a live game look back at earlier moves (move list taps, arrow keys) while play goes on. */
export function useMoveViewer(count: number, { snapBack = false }: { snapBack?: boolean } = {}): MoveViewer {
  const [picked, setPicked] = useState<Picked | null>(null);
  const last = count - 1;
  const selection = keepSelection(picked, count, snapBack);
  // Forget a discarded selection: a takeback followed by a different line can reach the same count again.
  if (selection !== picked) setPicked(selection);
  const viewing = selection?.index ?? null;
  return useMemo(
    () => ({
      viewing,
      current: viewing ?? last,
      last,
      select: (index: number) => setPicked(index >= last ? null : { index: Math.max(-1, index), count }),
      backToLive: () => setPicked(null),
    }),
    [viewing, last, count],
  );
}
