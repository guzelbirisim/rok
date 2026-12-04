/**
 * Spaced repetition for the opening repertoire (spec, Repertoire): Leitner boxes 1 to 5 with
 * intervals of 1, 3, 7, 16 and 35 days. A right answer moves a card up a box, a wrong one sends it back
 * to box 1, due tomorrow. Days are UTC epoch days, so "today" is the same for everyone.
 */

export const LEITNER_INTERVALS = [1, 3, 7, 16, 35] as const;
export const LEITNER_BOXES = LEITNER_INTERVALS.length;

const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC days since 1970-01-01. */
export function epochDay(ms: number): number {
  return Math.floor(ms / DAY_MS);
}

export interface SrsCard {
  /** 1 to 5. */
  box: number;
  /** Epoch day the card is due. */
  due: number;
}

/** A new card waits in box 1 and is due at once. */
export function newCard(today: number): SrsCard {
  return { box: 1, due: today };
}

export function isDue(card: SrsCard, today: number): boolean {
  return card.due <= today;
}

/** The card after one answer. Answering a card early (not due) still counts: it moves by the same rule. */
export function reviewCard(card: SrsCard, correct: boolean, today: number): SrsCard {
  if (!correct) return { box: 1, due: today + 1 };
  const box = Math.min(LEITNER_BOXES, Math.max(1, card.box) + 1);
  return { box, due: today + (LEITNER_INTERVALS[box - 1] ?? 1) };
}

/** Days until the card is due again, as shown after an answer ("Back in 3 days"). */
export function daysUntil(card: SrsCard, today: number): number {
  return Math.max(0, card.due - today);
}

/** "Your repertoire" skill: level n needs this many cards in box 2 or higher. */
export const REPERTOIRE_LEVEL_CARDS = [5, 15, 30, 50, 80] as const;

/** Repertoire skill level 0 to 5 from the number of cards in box 2 or higher. */
export function repertoireLevel(learnedCards: number): number {
  return REPERTOIRE_LEVEL_CARDS.filter((n) => learnedCards >= n).length;
}

/**
 * A course move's quiz progress: it counts as learned after two right answers on different days.
 * A wrong answer before that starts the count again.
 */
export interface QuizProgress {
  /** Day of the first right answer in the current count, or null. */
  firstDay: number | null;
  learned: boolean;
}

export function answerQuiz(progress: QuizProgress, correct: boolean, today: number): QuizProgress {
  if (progress.learned) return progress;
  if (!correct) return { firstDay: null, learned: false };
  if (progress.firstDay === null) return { firstDay: today, learned: false };
  return progress.firstDay === today ? progress : { firstDay: progress.firstDay, learned: true };
}
