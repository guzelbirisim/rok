// Daily quest scoring shared by the server, the web and the share text. No zod here, so the
// web shell may import these values without pulling zod into the first load.

export type QuestStars = 0 | 1 | 2 | 3;

/**
 * The accuracy (0-100, as in the game review) a quest win needs for 3 and 2 stars; any win gets 1.
 * They look high because a quest starts far ahead, where even loose moves cost little: of 226 wins
 * simulated with computer levels 1-6 as the player, about 4 in 10 reach 95 and 1 in 7 stay below 85.
 */
export const QUEST_STAR_ACCURACY = [95, 85] as const;

/** Stars for a quest win from its accuracy. */
export function accuracyStars(accuracy: number): QuestStars {
  const [three, two] = QUEST_STAR_ACCURACY;
  return accuracy >= three ? 3 : accuracy >= two ? 2 : 1;
}

/**
 * Stars for a win by its move count: 3 in 25 moves or fewer, 2 in 40, 1 in 60. For records against the
 * computer, and quest games stored before their stars were.
 */
export function moveStars(moves: number): QuestStars {
  if (moves <= 25) return 3;
  if (moves <= 40) return 2;
  return moves <= 60 ? 1 : 0;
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
