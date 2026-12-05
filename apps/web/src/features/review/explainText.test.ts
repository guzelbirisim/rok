import { detectMotifs, type Eval, explainMove } from '@rok/rules';
import { describe, expect, it } from 'vitest';
import { i18nIn } from '@/lib/i18n/testing';
import { explanationCopy, motifText, retryPrompt, tryFeedback } from './explainText';

const en = await i18nIn('en');
const cp = (value: number): Eval => ({ type: 'cp', value });
const mate = (moves: number, winner: 'white' | 'black'): Eval => ({ type: 'mate', moves, winner });
const mine = { mine: true, moverName: 'White' };

describe('motifText', () => {
  it('describes what a good move does', () => {
    expect(motifText(en, detectMotifs('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5')[0]!)).toBe('Rxd5 wins the knight on d5.');
    expect(motifText(en, detectMotifs('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7')[0]!)).toMatch(
      /^Nc7\+ attacks the (king|rook) and the (king|rook) at once\.$/,
    );
    expect(motifText(en, detectMotifs('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5')[0]!)).toBe('Bb5 pins the knight to the king.');
    expect(motifText(en, detectMotifs('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')[0]!)).toBe('Ra8# is checkmate on the back rank.');
  });

  it('talks about a move that was not played', () => {
    expect(motifText(en, detectMotifs('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5')[0]!, true)).toBe('Bb5 would pin the knight to the king.');
  });
});

describe('explanationCopy', () => {
  it('explains an allowed fork and names the better move', () => {
    const e = explainMove({
      fen: '4k3/8/8/8/3n4/8/7P/R3K3 w - - 0 1',
      played: 'h2h3',
      best: 'a1a4',
      reply: 'd4c2',
      before: cp(0),
      after: cp(-400),
    });
    const copy = explanationCopy(en, e, { san: 'h3', ...mine });
    expect(copy.headline).toBe('h3 allowed a fork');
    expect(copy.text).toMatch(/^After this, Nc2\+ attacks .* at once\. Better was Ra4\.$/);
    expect(copy.term).toBe('fork');
  });

  it('explains a missed capture', () => {
    const e = explainMove({ fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', played: 'e1e2', best: 'd1d5', before: cp(600), after: cp(0) });
    expect(explanationCopy(en, e, { san: 'Ke2', ...mine })).toEqual({
      headline: 'Ke2 missed winning the knight',
      text: 'Rxd5 would win the knight on d5.',
      term: 'hanging-piece',
    });
  });

  it('explains mates', () => {
    const allowed = explainMove({
      fen: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      played: 'd1d7',
      best: 'g1f1',
      reply: 'e8e1',
      before: cp(0),
      after: mate(1, 'black'),
    });
    expect(explanationCopy(en, allowed, { san: 'Rd7', ...mine }).text).toBe(
      'The king is stuck on its back rank, so Re1# is checkmate. Better was Kf1.',
    );
    const missed = explainMove({
      fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
      played: 'h2h3',
      best: 'a1a7',
      before: mate(3, 'white'),
      after: cp(300),
    });
    expect(explanationCopy(en, missed, { san: 'h3', ...mine })).toMatchObject({
      headline: 'h3 missed checkmate',
      text: 'There was checkmate in 3, starting with Ra7.',
    });
  });

  it('falls back to the swing, in the viewer’s words or the mover’s name', () => {
    const e = explainMove({ fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', played: 'e1d1', best: 'e1d2', before: cp(1200), after: cp(0) });
    expect(explanationCopy(en, e, { san: 'Kd1', ...mine }).text).toBe("You were winning. After this move it's about even. Better was Kd2.");
    expect(explanationCopy(en, e, { san: 'Kd1', mine: false, moverName: 'Alice' }).text).toBe(
      "Alice was winning. After this move it's about even. Better was Kd2.",
    );
    expect(explanationCopy(en, e, { san: 'Kd1', ...mine }).headline).toBe('Kd1 let the game slip');
  });

  it('keeps every sentence free of dashes', () => {
    const e = explainMove({ fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', played: 'e1d1', best: 'e1d2', before: cp(300), after: cp(200) });
    const { headline, text } = explanationCopy(en, e, { san: 'Kd1', ...mine });
    expect(`${headline} ${text}`).not.toMatch(/[\u2013\u2014]/);
    expect(text).toBe("This gives away some of the edge, but you're a bit better. Better was Kd2.");
  });
});

describe('Turkish', () => {
  it('puts the pieces in the right case', async () => {
    const tr = await i18nIn('tr');
    expect(motifText(tr, detectMotifs('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5')[0]!)).toBe('Bb5 atı şaha açmaza alıyor.');
    expect(motifText(tr, detectMotifs('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5')[0]!)).toBe('Rxd5 d5 karesindeki atı alıyor.');
  });
});

describe('retry copy', () => {
  const allowedFork = explainMove({
    fen: '4k3/8/8/8/3n4/8/7P/R3K3 w - - 0 1',
    played: 'h2h3',
    best: 'a1a4',
    reply: 'd4c2',
    before: cp(0),
    after: cp(-400),
  });
  const missedFork = explainMove({ fen: 'r3k3/8/8/1N6/8/8/7P/4K3 w - - 0 1', played: 'h2h3', best: 'b5c7', before: cp(500), after: cp(0) });

  it('says what went wrong without naming the better move', () => {
    expect(retryPrompt(en, allowedFork, 'h3')).toMatch(/^In the game you played h3 here\. After that, Nc2\+ attacks .* at once\.$/);
    expect(retryPrompt(en, missedFork, 'h3')).toBe('In the game you played h3 here. There was a fork here.');
    expect(retryPrompt(en, missedFork, 'h3')).not.toContain('Nc7');
  });

  it('explains a failed try the same way', () => {
    expect(tryFeedback(en, allowedFork, 'h3')).toMatch(/^After h3, Nc2\+ attacks/);
    expect(tryFeedback(en, missedFork, 'h3')).toBe("h3 isn't quite it.");
  });
});
