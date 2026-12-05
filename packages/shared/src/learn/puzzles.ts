import { z } from 'zod';

/** The themes the library is built from (Lichess theme names). */
export const LIBRARY_THEMES = [
  'fork',
  'pin',
  'skewer',
  'discoveredAttack',
  'hangingPiece',
  'mateIn1',
  'mateIn2',
  'backRankMate',
  'smotheredMate',
  'endgame',
  'opening',
  'trappedPiece',
] as const;
export type LibraryTheme = (typeof LIBRARY_THEMES)[number];

/** What a player can ask for: one library theme, or `mix` for all of them. */
export const PUZZLE_THEMES = [...LIBRARY_THEMES, 'mix'] as const;
export type PuzzleTheme = (typeof PUZZLE_THEMES)[number];

/** The theme chips on the puzzle screen, in canvas order. */
export const PUZZLE_CHIPS: readonly { theme: PuzzleTheme; label: string }[] = [
  { theme: 'fork', label: /*i18n*/ 'Forks' },
  { theme: 'pin', label: /*i18n*/ 'Pins' },
  { theme: 'mateIn1', label: /*i18n*/ 'Mate in 1' },
  { theme: 'mateIn2', label: /*i18n*/ 'Mate in 2' },
  { theme: 'hangingPiece', label: /*i18n*/ 'Hanging pieces' },
  { theme: 'endgame', label: /*i18n*/ 'Endgames' },
  { theme: 'mix', label: /*i18n*/ 'Mix' },
];

/** Short names for every theme, for plan items and captions. */
export const PUZZLE_THEME_NAMES: Record<PuzzleTheme, string> = {
  fork: /*i18n*/ 'Fork',
  pin: /*i18n*/ 'Pin',
  skewer: /*i18n*/ 'Skewer',
  discoveredAttack: /*i18n*/ 'Discovered attack',
  hangingPiece: /*i18n*/ 'Hanging piece',
  mateIn1: /*i18n*/ 'Mate in 1',
  mateIn2: /*i18n*/ 'Mate in 2',
  backRankMate: /*i18n*/ 'Back-rank mate',
  smotheredMate: /*i18n*/ 'Smothered mate',
  endgame: /*i18n*/ 'Endgame',
  opening: /*i18n*/ 'Opening',
  trappedPiece: /*i18n*/ 'Trapped piece',
  mix: /*i18n*/ 'Mixed',
};

/** A puzzle from the library (Lichess puzzle DB, CC0). `moves` are UCI; the first is the opponent's setup move. */
export interface LibraryPuzzle {
  id: string;
  /** Position before the opponent's setup move. */
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
}

/** Where an own-game puzzle came from, for the "From your games" card. */
export interface PuzzleOrigin {
  gameId: string;
  opponent: string;
  /** When the game ended (ms). */
  playedAt: number;
}

export interface PuzzleView extends LibraryPuzzle {
  /** Own-game puzzles never change the puzzle level (decision 10). */
  rated: boolean;
  fromGame: PuzzleOrigin | null;
}

export interface PuzzleProfileView {
  level: number;
  played: number;
  streak: number;
  best: number;
}

export interface PuzzleNextView {
  /** Null when every puzzle near the player's level in this theme is done. */
  puzzle: PuzzleView | null;
  profile: PuzzleProfileView;
}

export const PUZZLE_OUTCOMES = ['solved', 'hint', 'failed'] as const;
export type PuzzleOutcome = (typeof PUZZLE_OUTCOMES)[number];

export const puzzleNextInput = z.object({ theme: z.enum(PUZZLE_THEMES) });
export type PuzzleNextInput = z.infer<typeof puzzleNextInput>;

export const puzzleResultInput = z.object({
  id: z.string().min(1).max(80),
  outcome: z.enum(PUZZLE_OUTCOMES),
  ms: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60_000),
});
export type PuzzleResultInput = z.infer<typeof puzzleResultInput>;

export interface PuzzleResultView {
  profile: PuzzleProfileView;
  /** Change to the puzzle level; 0 for unrated puzzles and repeats. */
  delta: number;
}
