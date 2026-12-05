import type { HandBrainPiece, HandBrainReplay } from '@rok/shared';

/** What the brain said before one move: the piece and when, or `called: false` for a 2v1 solo player who just moved. */
export interface MoveCall {
  piece: HandBrainPiece;
  called: boolean;
  /** Ms the brain took to call it, from the end of the previous move; null without a call. */
  thinkMs: number | null;
}

/** One entry per move of a stored Hand and brain game, in move order. */
export function callsPerMove(replay: HandBrainReplay): MoveCall[] {
  const calls: MoveCall[] = [];
  let lastAt = 0;
  let pick: { piece: HandBrainPiece; at: number } | null = null;
  for (const { move, at } of replay.moves) {
    if (move.kind === 'pick') {
      pick = { piece: move.piece, at };
      continue;
    }
    calls.push(
      pick
        ? { piece: pick.piece, called: true, thinkMs: Math.max(0, pick.at - lastAt) }
        : { piece: move.piece, called: false, thinkMs: null },
    );
    pick = null;
    lastAt = at;
  }
  return calls;
}
