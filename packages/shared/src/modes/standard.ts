import { z } from 'zod';
import type { Color, GameResult, Termination } from '../games';

/** Classic 1v1 chess. */
export const standardConfigSchema = z.object({
  /** Null for an untimed game. */
  timeControl: z
    .object({
      initialMs: z
        .number()
        .int()
        .min(15_000)
        .max(3 * 60 * 60_000),
      incrementMs: z.number().int().min(0).max(60_000),
    })
    .nullable(),
  /** The challenger's (or first player's) color. */
  color: z.enum(['white', 'black', 'random']),
  /**
   * Counts for both players' ratings: needs a clock, and has no takebacks. Missing (games from before ratings)
   * is casual.
   */
  rated: z.boolean().optional(),
});
export type StandardConfig = z.infer<typeof standardConfigSchema>;

/** The clock a rated game is played with; null for a casual one. */
export function ratedClock({ rated, timeControl }: Pick<StandardConfig, 'rated' | 'timeControl'>): StandardConfig['timeControl'] {
  return rated ? timeControl : null;
}

export const standardCommandSchema = z.discriminatedUnion('type', [
  /** `ply` is the number of moves played when the move was made; a stale ply is rejected. */
  z.object({
    type: z.literal('move'),
    uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/),
    ply: z.number().int().min(0),
  }),
  z.object({ type: z.literal('resign') }),
  /** Ends the game without a result; only before both sides have moved. */
  z.object({ type: z.literal('abort') }),
  /** Offering while the opponent offers agrees to the draw; moving declines their offer. */
  /** Answers name the offer they answer (`drawOfferId` from the view), so a late answer can't hit a newer offer. */
  z.object({ type: z.literal('draw'), action: z.enum(['offer', 'accept', 'decline']), offerId: z.number().int().min(1).optional() }),
  /**
   * Takeback requests: ask after you've moved, the opponent accepts (with `undoOfferId`) or declines,
   * and you may cancel. Accepting takes back your last move, plus their reply if they already moved.
   */
  z.object({
    type: z.literal('undo'),
    action: z.enum(['offer', 'accept', 'decline', 'cancel']),
    offerId: z.number().int().min(1).optional(),
  }),
]);
export type StandardCommand = z.infer<typeof standardCommandSchema>;

export interface StandardMove {
  uci: string;
  san: string;
}

export interface StandardView {
  initialFen: string;
  fen: string;
  turn: Color;
  moves: StandardMove[];
  lastMove: { from: string; to: string } | null;
  check: boolean;
  /** Who has a draw offer on the table. */
  drawOffer: Color | null;
  /** The pending offer's id, for answering it. */
  drawOfferId: number | null;
  /** Who is asking to take back moves, and the request's id for answering it. */
  undoOffer: Color | null;
  undoOfferId: number | null;
  /** The viewer may ask for a takeback now (they've moved, nothing pending, not turned down since the last move, not a rated or tournament game). */
  canUndo: boolean;
  /** Abort is allowed until both sides have moved. */
  canAbort: boolean;
  /** The viewer's color; null for spectators. */
  you: Color | null;
  /** UCI moves the viewer may play now; empty unless it's their turn. */
  legalMoves: string[];
  outcome: { result: GameResult | null; termination: Termination } | null;
}

declare module '../sessions' {
  interface ModeConfigs {
    standard: StandardConfig;
  }
  interface ModeCommands {
    standard: StandardCommand;
  }
  interface ModeViews {
    standard: StandardView;
  }
}
