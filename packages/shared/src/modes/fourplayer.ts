import { z } from 'zod';
import { standardConfigSchema } from './standard';

/** The four armies in turn order: Red bottom, Blue left, Yellow top, Green right. Seat ids are the army names. */
export const FOUR_ARMIES = ['red', 'blue', 'yellow', 'green'] as const;
export type FourArmy = (typeof FOUR_ARMIES)[number];

export type FourVariant = 'ffa' | 'teams';

/** 4 Player Chess on chess.com's 160-square board. */
export const fourPlayerConfigSchema = z.object({
  /** ffa: every player for themselves, most points wins. teams: Red+Yellow against Blue+Green, first mate wins. */
  variant: z.enum(['ffa', 'teams']),
  /** Per-player clock; null for an untimed game. */
  timeControl: standardConfigSchema.shape.timeControl,
});
export type FourPlayerConfig = z.infer<typeof fourPlayerConfigSchema>;

export const fourPlayerCommandSchema = z.discriminatedUnion('type', [
  /** Squares a..n and 1..14, e.g. "h2h4" or "e10e11n". `ply` is the move count when it was made. */
  z.object({
    type: z.literal('move'),
    uci: z.string().regex(/^[a-n](?:1[0-4]|[1-9])[a-n](?:1[0-4]|[1-9])[qrbn]?$/),
    ply: z.number().int().min(0),
  }),
  /** FFA: your army turns grey and your king walks on its own. Teams: your team loses. */
  z.object({ type: z.literal('resign') }),
  /** FFA with two players left: the leader ends the game when nobody can catch up. */
  z.object({ type: z.literal('claim') }),
]);
export type FourPlayerCommand = z.infer<typeof fourPlayerCommandSchema>;

export type FourPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface FourPiece {
  /** e.g. "h1", "a7", "g14". */
  square: string;
  army: FourArmy;
  type: FourPieceType;
  /** Grey: its army is out (or only its king walks on). Grey pieces don't move, check or score. */
  live: boolean;
}

/** active: playing. zombie: resigned or out of time; only the king is live and walks at random. out: eliminated. */
export type FourStatus = 'active' | 'zombie' | 'out';

export type FourOutReason = 'checkmated' | 'stalemated' | 'king-captured' | 'resigned' | 'timeout' | 'abandoned' | 'claimed' | 'empty';

export interface FourPlayerState {
  status: FourStatus;
  reason: FourOutReason | null;
  /** FFA points; always 0 in Teams. */
  points: number;
  inCheck: boolean;
}

export type FourScoreReason = 'capture' | 'checkmate' | 'stalemate' | 'double-check' | 'triple-check' | 'draw' | 'last-standing';

export type FourEvent =
  | { kind: 'score'; ply: number; army: FourArmy; points: number; reason: FourScoreReason; target: FourArmy | null }
  | { kind: 'out'; ply: number; army: FourArmy; reason: FourOutReason; by: FourArmy | null };

export type FourEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'king-captured'
  | 'resign'
  | 'timeout'
  | 'abandoned'
  | 'claim'
  | 'threefold'
  | 'fifty-move'
  | 'insufficient';

export interface FourPlayerView {
  variant: FourVariant;
  pieces: FourPiece[];
  /** Null once the game is over. */
  turn: FourArmy | null;
  /** Moves played so far; send it with a move. */
  ply: number;
  players: Record<FourArmy, FourPlayerState>;
  lastMove: { army: FourArmy; from: string; to: string } | null;
  /** The viewer's army; null for spectators. */
  you: FourArmy | null;
  /** Moves the viewer may play now; empty unless it's their turn. */
  legalMoves: string[];
  /** FFA: the viewer may claim the win now. */
  canClaim: boolean;
  /** Latest points and eliminations, oldest first. */
  events: FourEvent[];
  outcome: { winners: FourArmy[]; reason: FourEndReason; draw: boolean } | null;
}

declare module '../sessions' {
  interface ModeConfigs {
    fourplayer: FourPlayerConfig;
  }
  interface ModeCommands {
    fourplayer: FourPlayerCommand;
  }
  interface ModeViews {
    fourplayer: FourPlayerView;
  }
}
