import { describe, expect, it } from 'vitest';
import { answerQuiz, daysUntil, epochDay, isDue, newCard, repertoireLevel, reviewCard } from './srs';

describe('Leitner scheduling', () => {
  const day = epochDay(Date.UTC(2026, 11, 4, 18));

  it('uses UTC days', () => {
    expect(epochDay(Date.UTC(2026, 11, 4, 0))).toBe(day);
    expect(epochDay(Date.UTC(2026, 11, 4, 23, 59))).toBe(day);
    expect(epochDay(Date.UTC(2026, 11, 5))).toBe(day + 1);
  });

  it('starts new cards in box 1, due today', () => {
    expect(newCard(day)).toEqual({ box: 1, due: day });
    expect(isDue(newCard(day), day)).toBe(true);
  });

  it('moves right answers up a box with 3, 7, 16 and 35 day gaps', () => {
    let card = newCard(day);
    let today = day;
    const gaps: number[] = [];
    for (let i = 0; i < 5; i++) {
      card = reviewCard(card, true, today);
      gaps.push(daysUntil(card, today));
      expect(isDue(card, today)).toBe(false);
      today = card.due;
      expect(isDue(card, today)).toBe(true);
    }
    expect(gaps).toEqual([3, 7, 16, 35, 35]);
    expect(card.box).toBe(5);
  });

  it('sends a wrong answer back to box 1, due tomorrow', () => {
    const card = { box: 4, due: day };
    expect(reviewCard(card, false, day)).toEqual({ box: 1, due: day + 1 });
    expect(isDue(reviewCard(card, false, day), day)).toBe(false);
    expect(isDue(reviewCard(card, false, day), day + 1)).toBe(true);
  });

  it('keeps a late card due until it is answered', () => {
    expect(isDue({ box: 3, due: day - 10 }, day)).toBe(true);
    expect(reviewCard({ box: 3, due: day - 10 }, true, day)).toEqual({ box: 4, due: day + 16 });
  });

  it('turns learned cards into repertoire skill levels', () => {
    expect([0, 4, 5, 14, 15, 30, 49, 50, 79, 80, 500].map(repertoireLevel)).toEqual([0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5]);
  });
});

describe('course quiz', () => {
  const fresh = { firstDay: null, learned: false };

  it('needs two right answers on different days', () => {
    const once = answerQuiz(fresh, true, 100);
    expect(once).toEqual({ firstDay: 100, learned: false });
    expect(answerQuiz(once, true, 100)).toEqual(once);
    expect(answerQuiz(once, true, 102)).toEqual({ firstDay: 100, learned: true });
  });

  it('restarts the count after a wrong answer, but never unlearns', () => {
    expect(answerQuiz(answerQuiz(fresh, true, 100), false, 101)).toEqual(fresh);
    const learned = { firstDay: 100, learned: true };
    expect(answerQuiz(learned, false, 200)).toBe(learned);
  });
});
