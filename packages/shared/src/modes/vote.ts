import { z } from 'zod';
import type { Color, GameResult, Termination } from '../games';

/** Most players one vote team can have. */
export const VOTE_TEAM_SIZE = 8;

/** Teams vote on every move; the most popular move plays when the timer runs out. */
export const voteConfigSchema = z.object({
  /** 'team': team White against team Black. 'computer': everyone plays White against the server engine. */
  opponent: z.enum(['team', 'computer']),
  /** The computer's level (1-8, see AI_LEVELS); used against the computer. */
  engineLevel: z.number().int().min(1).max(8).default(3),
  /** How long each vote lasts. */
  voteSeconds: z.number().int().min(10).max(120).default(30),
});
export type VoteConfig = z.infer<typeof voteConfigSchema>;

/** What a vote can be for besides a move. */
export const RESIGN_VOTE = 'resign';

export const voteCommandSchema = z.discriminatedUnion('type', [
  /**
   * Votes for a UCI move (or 'resign') in the vote that started at `ply` moves. Voting again
   * changes the vote; a vote for an earlier ply is rejected as stale.
   */
  z.object({
    type: z.literal('vote'),
    choice: z.union([z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/), z.literal(RESIGN_VOTE)]),
    ply: z.number().int().min(0),
  }),
]);
export type VoteCommand = z.infer<typeof voteCommandSchema>;

/** How a move was chosen: by most votes, at random because nobody voted, or by the computer. */
export type VoteMoveSource = 'vote' | 'random' | 'computer';

export interface VoteMove {
  uci: string;
  san: string;
  by: VoteMoveSource;
  /** Votes the move got; 0 for random and computer moves. */
  votes: number;
}

export interface VoteTally {
  /** A UCI move or 'resign'. */
  choice: string;
  votes: number;
}

export interface VoteView {
  initialFen: string;
  fen: string;
  turn: Color;
  moves: VoteMove[];
  lastMove: { from: string; to: string } | null;
  check: boolean;
  opponent: 'team' | 'computer';
  /** The computer's side, against the computer. */
  computer: Color | null;
  /** 'voting': the side to move is voting until `deadlineAt`. 'thinking': the computer is choosing. */
  phase: 'voting' | 'thinking' | 'over';
  deadlineAt: number | null;
  /** The viewer's team; null for spectators. */
  you: Color | null;
  /** Seats of each team still in the game. */
  members: Record<Color, string[]>;
  /** How many have voted in the current vote; everyone sees this. */
  voteCount: number;
  /** The voting team's tallies, most votes first. Only that team sees them (null for everyone else). */
  tally: VoteTally[] | null;
  /** Seats that voted in the current vote; only the voting team sees them. */
  voted: string[] | null;
  /** The viewer's current vote. */
  myVote: string | null;
  /** UCI moves the viewer may vote for; empty unless their team is voting. */
  legalMoves: string[];
  outcome: { result: GameResult | null; termination: Termination } | null;
}

declare module '../sessions' {
  interface ModeConfigs {
    vote: VoteConfig;
  }
  interface ModeCommands {
    vote: VoteCommand;
  }
  interface ModeViews {
    vote: VoteView;
  }
}
