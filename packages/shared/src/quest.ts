// Daily quest scoring shared by the server, the web and the share text. No zod here, so the
// web shell may import these values without pulling zod into the first load.

/** The most moves a win may take for 3, 2 and 1 stars. Past the last one the quest is lost. */
export const QUEST_STAR_MOVES = [25, 40, 60] as const;

export type QuestStars = 0 | 1 | 2 | 3;

/**
 * Stars for an attempt: 3 for a win in 25 moves or fewer, 2 in 40, 1 in 60; 0 for anything else.
 * `helped` (the safety net was used) caps a win at 2 stars.
 */
export function questStars(status: 'won' | 'failed' | 'playing', playerMoves: number, helped = false): QuestStars {
  if (status !== 'won') return 0;
  const [three, two, one] = QUEST_STAR_MOVES;
  if (playerMoves <= three && !helped) return 3;
  if (playerMoves <= two) return 2;
  if (playerMoves <= one) return 1;
  return 0;
}

export interface StarsOnTrack {
  /** Stars a win on your next move would earn. */
  stars: QuestStars;
  /** Moves you can still play (this one included) and keep those stars; 0 when no stars are left. */
  movesLeft: number;
}

/** What is still possible after `playerMoves` moves: "11 moves left for 3 stars". */
export function starsOnTrack(playerMoves: number, helped = false): StarsOnTrack {
  const stars = questStars('won', playerMoves + 1, helped);
  if (stars === 0) return { stars, movesLeft: 0 };
  return { stars, movesLeft: QUEST_STAR_MOVES[3 - stars]! - playerMoves };
}

/** How good one move was: the move classifier's labels (`Classification` in @rok/rules). */
export type MoveQuality =
  | 'brilliant'
  | 'great'
  | 'tricky'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export const MOVE_QUALITIES: readonly MoveQuality[] = [
  'brilliant',
  'great',
  'tricky',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/** "⭐⭐☆" for share text. */
export function starsText(stars: QuestStars): string {
  return '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
}
