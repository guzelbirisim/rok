import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { moveToUci } from '@rok/rules';
import type { SimulBoardView, SimulView } from '@rok/shared';
import { decidePremove, type Premove, type PremoveDecision } from '@/boards/premove';

type BoardBits = Pick<SimulBoardView, 'seat' | 'outcome' | 'turn' | 'hostColor'>;

const waiting = (b: BoardBits) => b.outcome === null && b.turn === b.hostColor;

/**
 * The next board after `current` (going round) that waits for the host, or null when no other
 * board does. The host works through the boards in order, like walking round the tables.
 */
export function nextWaitingBoard(boards: readonly BoardBits[], current: string | null): string | null {
  const start = boards.findIndex((b) => b.seat === current);
  for (let step = 1; step <= boards.length; step++) {
    const b = boards[(start + step) % boards.length]!;
    if (b.seat !== current && waiting(b)) return b.seat;
  }
  return null;
}

/** Where a screen opens: your own board, else the first board waiting for the host, else the first still on. */
export function firstBoard(view: Pick<SimulView, 'boards' | 'yourBoard'>): string | null {
  if (view.yourBoard) return view.yourBoard;
  return (view.boards.find(waiting) ?? view.boards.find((b) => b.outcome === null) ?? view.boards[0])?.seat ?? null;
}

/** A finished board's badge: "1-0", "0-1", "½-½", or "Off" for an aborted one. Null while it's on. */
export function boardBadge(outcome: SimulBoardView['outcome']): string | null {
  if (!outcome) return null;
  if (outcome.result === null) return i18n._(msg({ message: 'Off', context: 'aborted board' }));
  return outcome.result === '1/2-1/2' ? '½-½' : outcome.result;
}

/** How a finished board went for one side: 'win', 'loss', 'draw', or 'off' when it was aborted. */
export function boardOutcomeFor(
  board: Pick<SimulBoardView, 'outcome' | 'hostColor'>,
  host: boolean,
): 'win' | 'loss' | 'draw' | 'off' | null {
  const result = board.outcome?.result;
  if (board.outcome === null) return null;
  if (!result) return 'off';
  if (result === '1/2-1/2') return 'draw';
  const hostWon = (result === '1-0') === (board.hostColor === 'white');
  return hostWon === host ? 'win' : 'loss';
}

/** A host premove on one board, with how many moves that board showed when it was queued. */
export interface HostPremove extends Premove {
  /** Plies on the board as the host saw it, their own unconfirmed move included. */
  after: number;
}

/**
 * What to do with the host's premove on `board`: wait for the friend's reply to the position it was
 * queued in, then play it if it's legal there, or drop it (also when the board is over).
 */
export function hostPremoveStep(
  board: Pick<SimulBoardView, 'fen' | 'hostColor' | 'moves' | 'outcome' | 'legalMoves'>,
  premove: HostPremove,
): PremoveDecision {
  if (board.outcome) return { kind: 'drop' };
  // The host's own move may still be on its way; the server's position would look like their turn.
  if (board.moves.length <= premove.after) return { kind: 'wait' };
  const decision = decidePremove(board.fen, board.hostColor, premove);
  if (decision.kind === 'play' && !board.legalMoves.includes(moveToUci(decision.move))) return { kind: 'drop' };
  return decision;
}
