import { z } from 'zod';
import { DRILL_IDS, type DrillId, SKILL_LEVELS } from './catalog';

/** Endgame drills and theory skills (spec, Endgames; canvases 07 and 15). Content lives on the server. */

/** The theory skills this area owns; each has 5 levels of `ENDGAME_EXERCISES` exercises. */
export const ENDGAME_SKILL_IDS = ['key-squares', 'opposition', 'rook-endings'] as const;
export type EndgameSkillId = (typeof ENDGAME_SKILL_IDS)[number];
export const ENDGAME_EXERCISES = 5;

/** A drawn exercise or the hold-the-draw drill passes once the defender survives this many moves. */
export const HOLD_MOVES = 10;
/** No pawn moves and no captures in 3-piece mates: 50 moves is the 50-move rule. */
export const DRILL_MOVE_LIMIT = 50;

export const endgameDrillInput = z.object({ id: z.enum(DRILL_IDS) });

export const endgameExerciseInput = z.object({
  skill: z.enum(ENDGAME_SKILL_IDS),
  level: z.number().int().min(1).max(SKILL_LEVELS),
  index: z
    .number()
    .int()
    .min(0)
    .max(ENDGAME_EXERCISES - 1),
});

/** `move`: the bot's reply for the side to move. `hint`: the best move for the player, who is to move. */
export const endgameReplyInput = z.object({ fen: z.string().min(20).max(100), mode: z.enum(['move', 'hint']) });
export type EndgameReplyInput = z.infer<typeof endgameReplyInput>;

/** What the player has to do: mate, promote safely, or hold the draw. */
export type EndgameGoal = 'mate' | 'promote' | 'hold';
export type EndgameSide = 'white' | 'black';

export interface EndgameDrillView {
  id: DrillId;
  /** 1 to 4, for "Endgame drill · 1 of 4". */
  number: number;
  title: string;
  /** Start position; the player moves first. */
  fen: string;
  player: EndgameSide;
  goal: EndgameGoal;
  /** 3 stars at or under par moves (mate and promote); hold drills grade by hints instead. */
  par: number;
  /** The coach's opening line, with RichText marks. */
  intro: string;
  /** Goal panel caption, e.g. "Mate in 10 moves or fewer for 3 stars". */
  goalText: string;
}

/** The result of a position for the side to move. */
export type EndgameResult = 'win' | 'draw' | 'loss';

export interface EndgameExerciseView {
  skill: EndgameSkillId;
  level: number;
  index: number;
  fen: string;
  /** The side the exercise is graded for. The other side can be tried for practice. */
  player: EndgameSide;
  /** Win: promote safely or mate. Draw: hold for HOLD_MOVES moves, or take the last pawn. */
  goal: 'win' | 'draw';
  /** "Result if both play perfectly". */
  result: 'White wins' | 'Black wins' | 'Draw';
  /** The level's rule card (small print under the prompt). */
  rule: string;
  /** The coach's explanation of this position, with RichText marks. */
  text: string;
  /** Squares to point at: key squares (good), opposition squares (circles). */
  marks: { good?: string[]; circles?: string[] };
  /** A suggested first move, drawn as an arrow. */
  arrow: { from: string; to: string } | null;
  /** One line about what the next exercise adds; null on the last one. */
  next: string | null;
}

export interface EndgameReplyView {
  /** UCI; null when the side to move has no legal move. */
  move: string | null;
  /** The position's result for the side to move, before `move`; null when nothing could judge it. */
  result: EndgameResult | null;
  /** Perfect: our tables or the tablebase. Strong: the engine stood in. */
  defense: 'perfect' | 'strong';
}
