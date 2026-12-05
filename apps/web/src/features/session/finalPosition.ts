import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { GameResult, SessionResult } from '@rok/shared';
import { Chess, type Color } from 'chess.js';

/** How long the final position stays on its own before the result comes in. */
export const FINAL_PAUSE_MS = 2500;

/**
 * Result reasons (session results and board terminations) that a move on the board caused: the final
 * position is the story, so the screen pauses on it. Resigning, flagging, agreeing or leaving is not.
 */
const BOARD_REASONS: Readonly<Record<string, true>> = {
  checkmate: true,
  stalemate: true,
  insufficient: true,
  threefold: true,
  'fifty-move': true,
  'king-captured': true,
  explosion: true,
  'king-of-the-hill': true,
  'three-checks': true,
  'lost-every-piece': true,
  'horde-captured': true,
  'last-standing': true,
};

/** True when `reason` comes from a move on the board (checkmate, a draw by repetition, an explosion). */
export const isBoardReason = (reason: string): boolean => Object.hasOwn(BOARD_REASONS, reason);

interface EndedSession {
  mode: string;
  result: SessionResult | null;
  /** Only read for simuls: `{ boards: { outcome }[] }`. */
  game: unknown;
}

/**
 * Did this session end with a move on the board? A simul's reason is its score line, so its boards
 * decide: it counts when any board ended on the board, since the last one to finish is usually the
 * one that ended the match and the view doesn't say which that was.
 */
export function endedOnBoard({ mode, result, game }: EndedSession): boolean {
  if (!result || result.kind === 'aborted') return false;
  if (mode !== 'simul') return isBoardReason(result.reason);
  const boards = (game as { boards?: readonly { outcome: { termination: string } | null }[] } | null)?.boards ?? [];
  return boards.some((b) => b.outcome !== null && isBoardReason(b.outcome.termination));
}

const BADGES: Readonly<Record<string, MessageDescriptor>> = {
  checkmate: msg`Checkmate`,
  stalemate: msg`Stalemate`,
  insufficient: msg`Draw`,
  threefold: msg`Repetition`,
  'fifty-move': msg`50-move draw`,
  'move-limit': msg`Out of moves`,
  'king-captured': msg`King taken`,
  explosion: msg`Boom!`,
  'king-of-the-hill': msg`King of the hill`,
  'three-checks': msg`Third check`,
  'lost-every-piece': msg`No pieces left`,
  'horde-captured': msg`Horde wiped out`,
  'last-standing': msg`Last one standing`,
  resign: msg`Resigned`,
  timeout: msg`Out of time`,
  abandoned: msg`Left the game`,
  agreement: msg`Draw agreed`,
  claim: msg`Claimed`,
  aborted: msg`Aborted`,
};

/** The few words on the board's result badge: "Checkmate", "Stalemate", "Out of time". */
export const badgeText = (reason: string): MessageDescriptor => BADGES[reason] ?? msg`Game over`;

export type MarkTone = 'loss' | 'win' | 'draw';

export interface FinalMarks {
  /** King squares to glow: red for the mated king, gold for the winner's. */
  glows: { square: string; tone: MarkTone }[];
  /** The badge, pinned to a square (the losing or stalemated king) or the middle of the board when null. */
  badge: { square: string | null; text: MessageDescriptor; tone: MarkTone };
}

/**
 * A Bughouse ending as the result of one board, for `finalMarks`: only the board where it happened gets
 * marks. Team 1 is white on board A and black on board B.
 */
export function bughouseBoardOutcome(
  outcome: { winner: 'team1' | 'team2' | null; board: 'a' | 'b' | null; reason: string } | null,
  board: 'a' | 'b',
): { result: GameResult | null; termination: string } | null {
  if (!outcome || outcome.board !== board || outcome.reason === 'aborted') return null;
  if (!outcome.winner) return { result: '1/2-1/2', termination: outcome.reason };
  const whiteWon = (outcome.winner === 'team1') === (board === 'a');
  return { result: whiteWon ? '1-0' : '0-1', termination: outcome.reason };
}

/**
 * What to draw on a finished 8x8 board: `fen` is the final position, `outcome` the board's result.
 * Null while the game is on or when it was aborted. A loser's king only glows red when the board
 * beat it (mate); after a resignation or a flag the badge sits on it without the red.
 */
export function finalMarks(fen: string, outcome: { result: GameResult | null; termination: string } | null): FinalMarks | null {
  if (!outcome?.result) return null;
  const chess = new Chess(fen, { skipValidation: true });
  const king = (color: Color) => chess.findPiece({ type: 'k', color })[0] ?? null;
  const text = badgeText(outcome.termination);
  const winner: Color | null = outcome.result === '1-0' ? 'w' : outcome.result === '0-1' ? 'b' : null;
  if (!winner) {
    // A stalemated king is the reason for the draw; other draws belong to the whole board.
    const square = outcome.termination === 'stalemate' ? king(chess.turn()) : null;
    return { glows: [], badge: { square, text, tone: 'draw' } };
  }
  const loser = winner === 'w' ? 'b' : 'w';
  const won = king(winner);
  const lost = king(loser);
  const onBoard = isBoardReason(outcome.termination);
  const glows: FinalMarks['glows'] = [];
  if (lost && onBoard) glows.push({ square: lost, tone: 'loss' });
  if (won) glows.push({ square: won, tone: 'win' });
  return { glows, badge: { square: lost, text, tone: onBoard ? 'loss' : 'draw' } };
}
