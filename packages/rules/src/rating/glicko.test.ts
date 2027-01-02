import { describe, expect, it } from 'vitest';
import { afterBreak, isProvisional, NEW_PLAYER, rateGame, ratingPool, ratingTier, repeatWeight } from './glicko';

describe('rateGame', () => {
  it("matches Glickman's worked example, one game at a time", () => {
    // From "The Glicko system": 1500 (RD 200) beats 1400 (RD 30).
    const after = rateGame({ rating: 1500, sd: 200 }, { rating: 1400, sd: 30 }, 1);
    expect(after.rating).toBeCloseTo(1563.6, 0);
    expect(after.sd).toBeCloseTo(175.2, 0);
  });

  it('moves new players far and settled ones little, by the same amount both ways', () => {
    const fresh = rateGame(NEW_PLAYER, NEW_PLAYER, 1).rating - NEW_PLAYER.rating;
    const settled = { rating: 1200, sd: 60 };
    const won = rateGame(settled, settled, 1).rating - 1200;
    expect(fresh).toBeGreaterThan(100);
    expect(won).toBeGreaterThan(5);
    expect(won).toBeLessThan(12);
    expect(rateGame(settled, settled, 0).rating - 1200).toBeCloseTo(-won, 10);
    expect(rateGame(settled, settled, 0.5).rating).toBeCloseTo(1200, 10);
  });

  it('pays more for beating someone stronger', () => {
    const me = { rating: 1000, sd: 80 };
    const gain = (rating: number) => rateGame(me, { rating, sd: 80 }, 1).rating - 1000;
    expect(gain(1400)).toBeGreaterThan(gain(1000));
    expect(gain(1000)).toBeGreaterThan(gain(600));
  });

  it('never drops below 100', () => {
    expect(rateGame({ rating: 110, sd: 350 }, { rating: 100, sd: 60 }, 0).rating).toBe(100);
  });

  it('settles after a handful of games', () => {
    let a = NEW_PLAYER;
    let b = NEW_PLAYER;
    let games = 0;
    while (isProvisional(a.sd)) {
      [a, b] = [rateGame(a, b, games % 2), rateGame(b, a, (games + 1) % 2)];
      games++;
    }
    expect(games).toBeGreaterThanOrEqual(4);
    expect(games).toBeLessThanOrEqual(10);
  });
});

describe('repeat games', () => {
  it('counts a pair less and less over a day, never for nothing', () => {
    expect([0, 1, 2, 3, 4, 50].map(repeatWeight)).toEqual([1, 1, 0.5, 0.25, 0.1, 0.1]);
  });

  it('moves the rating and the certainty by less when a game counts less', () => {
    const me = { rating: 1000, sd: 200 };
    const full = rateGame(me, me, 1);
    const tenth = rateGame(me, me, 1, 0.1);
    expect(tenth.rating - 1000).toBeGreaterThan(0);
    expect(tenth.rating - 1000).toBeLessThan((full.rating - 1000) / 4);
    expect(tenth.sd).toBeGreaterThan(full.sd);
  });
});

describe('ratingTier', () => {
  it('names a rating from the tier it reaches', () => {
    expect([100, 699, 700, 1299, 1300, 2500].map(ratingTier)).toEqual(['wood', 'wood', 'bronze', 'silver', 'gold', 'master']);
  });
});

describe('afterBreak', () => {
  it("fades the certainty, not the rating, up to a new player's", () => {
    expect(afterBreak({ rating: 1200, sd: 60 }, 365).sd).toBeCloseTo(150, 5);
    expect(afterBreak({ rating: 1200, sd: 60 }, 100_000)).toEqual({ rating: 1200, sd: 350 });
  });
});

describe('ratingPool', () => {
  it('splits clocks by estimated length', () => {
    const pool = (minutes: number, seconds: number) => ratingPool({ initialMs: minutes * 60_000, incrementMs: seconds * 1000 });
    expect([pool(1, 0), pool(2, 1), pool(3, 0), pool(5, 0), pool(10, 0), pool(15, 10)]).toEqual([
      'bullet',
      'bullet',
      'blitz',
      'blitz',
      'rapid',
      'rapid',
    ]);
  });
});
