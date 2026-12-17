import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { DRILL_MOVE_LIMIT, type EndgameGoal, type EndgameResult, HOLD_MOVES } from '@rok/shared';
import type { Chess, Move } from 'chess.js';

/** How a run ended, with the coach's line about it. */
export interface EndgameEnd {
  won: boolean;
  text: MessageDescriptor;
}

/** After the player's move, before the bot answers: mates, stalemates and draws decide at once. */
export function judgePlayerMove(goal: EndgameGoal, board: Chess): EndgameEnd | null {
  if (board.isCheckmate()) return { won: true, text: msg`Checkmate! Nicely done.` };
  if (board.isStalemate())
    return goal === 'hold'
      ? { won: true, text: msg`Stalemate: no moves and no check. That is a draw, and you held it.` }
      : { won: false, text: msg`Stalemate! The king has no move and isn't in check, so it's a draw. Leave it a square next time.` };
  if (board.isInsufficientMaterial())
    return goal === 'hold'
      ? { won: true, text: msg`The pawn is gone. Nothing left to win with: a draw.` }
      : { won: false, text: msg`Your last piece is gone, so the game is a draw.` };
  return null;
}

/**
 * The server's verdict on the position after the player's move (`result` is for the bot, who moves next).
 * Throwing away the theoretical result ends the run; a safe promotion completes a "promote" goal.
 */
export function judgeVerdict(goal: EndgameGoal, result: EndgameResult | null, promoted: boolean, practice: boolean): EndgameEnd | null {
  // The opposite side is not expected to win. Let it play out rather than failing before its first move.
  if (result === null || (practice && !promoted)) return null;
  if (goal === 'hold')
    return result === 'win' ? { won: false, text: msg`That lets White win. Watch the bot finish it, then try again.` } : null;
  if (result !== 'loss')
    return { won: false, text: promoted ? msg`The new queen falls or stalemates: a draw.` : msg`That lets Black escape: the win is gone.` };
  if (promoted && goal === 'promote') return { won: true, text: msg`A new queen, and it is safe. That is the win.` };
  return null;
}

/** After the bot's move: its mate or stalemate, the move limit, and the hold goal's finish line. */
export function judgeBotMove(goal: EndgameGoal, board: Chess, playerMoves: number, move: Move, practice: boolean): EndgameEnd | null {
  if (board.isCheckmate()) return { won: false, text: msg`Checkmate. The bot found it.` };
  if (board.isStalemate() || board.isInsufficientMaterial())
    return goal === 'hold' ? { won: true, text: msg`A draw. You held it!` } : { won: false, text: msg`That ended in a draw.` };
  if (goal === 'hold' && move.promotion) return { won: false, text: msg`The bot promoted its pawn.` };
  if (goal === 'promote' && move.captured === 'p') return { won: false, text: msg`The bot captured your pawn.` };
  if (goal === 'hold' && !board.findPiece({ type: 'p', color: 'w' }).length)
    return { won: true, text: msg`The pawn is gone. You held the draw!` };
  const hold = HOLD_MOVES;
  const limit = DRILL_MOVE_LIMIT;
  if (goal === 'hold' && playerMoves >= HOLD_MOVES)
    return { won: true, text: practice ? msg`You stopped the pawn for ${hold} moves!` : msg`${hold} moves and still a draw. You held it!` };
  if (goal !== 'hold' && playerMoves >= DRILL_MOVE_LIMIT)
    return { won: false, text: msg`${limit} moves without a capture or a pawn move: a draw by the 50-move rule.` };
  return null;
}
