import { z } from 'zod';
import type { Color, GameResult, Termination } from '../games';
import { standardConfigSchema } from './standard';

/** chess.js piece letters: pawn, knight, bishop, rook, queen, king. */
export const HAND_BRAIN_PIECES = ['p', 'n', 'b', 'r', 'q', 'k'] as const;
export type HandBrainPiece = (typeof HAND_BRAIN_PIECES)[number];

export type HandBrainRole = 'brain' | 'hand';

/** Teams of two: the brain names a piece type, the hand moves a piece of that type. */
export const handBrainConfigSchema = z.object({
  /** One clock per team. Null for an untimed game. */
  timeControl: standardConfigSchema.shape.timeControl.default({ initialMs: 10 * 60_000, incrementMs: 0 }),
});
export type HandBrainConfig = z.infer<typeof handBrainConfigSchema>;

/** `ply` is the number of moves played when the command was made; a stale ply is rejected. */
export const handBrainCommandSchema = z.discriminatedUnion('type', [
  /** The brain names the piece type the hand must move. Final once said. */
  z.object({ type: z.literal('pick'), piece: z.enum(HAND_BRAIN_PIECES), ply: z.number().int().min(0) }),
  z.object({
    type: z.literal('move'),
    uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/),
    ply: z.number().int().min(0),
  }),
  z.object({ type: z.literal('resign') }),
  /** Ends the game without a result; only before both teams have moved. */
  z.object({ type: z.literal('abort') }),
  /** Either team member speaks for the team. Moving declines the other team's offer. */
  z.object({ type: z.literal('draw'), action: z.enum(['offer', 'accept', 'decline']), offerId: z.number().int().min(1).optional() }),
]);
export type HandBrainCommand = z.infer<typeof handBrainCommandSchema>;

export interface HandBrainMove {
  uci: string;
  san: string;
  /** The type the brain called for this move. */
  piece: HandBrainPiece;
}

export interface HandBrainView {
  initialFen: string;
  fen: string;
  turn: Color;
  moves: HandBrainMove[];
  lastMove: { from: string; to: string } | null;
  check: boolean;
  /** 'pick': the side to move's brain is choosing. 'move': their hand is moving `pick`. */
  phase: 'pick' | 'move';
  /** The type the side to move's brain called; everyone hears it, like over the board. */
  pick: HandBrainPiece | null;
  drawOffer: Color | null;
  /** The pending offer's id; answers send it back. */
  drawOfferId: number | null;
  canAbort: boolean;
  /** The viewer's team and role; null for spectators. */
  you: { color: Color; role: HandBrainRole } | null;
  /** Piece types with a legal move, for the brain about to pick; empty for everyone else. */
  pickable: HandBrainPiece[];
  /** UCI moves of the called type, for the hand about to move; empty for everyone else. */
  legalMoves: string[];
  outcome: { result: GameResult | null; termination: Termination } | null;
}

declare module '../sessions' {
  interface ModeConfigs {
    handbrain: HandBrainConfig;
  }
  interface ModeCommands {
    handbrain: HandBrainCommand;
  }
  interface ModeViews {
    handbrain: HandBrainView;
  }
}
