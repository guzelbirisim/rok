import type { DailyLeaderboard, DailyLeaderboardEntry, PublicUser } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import {
  budgetTicks,
  clearedCount,
  clearedLine,
  isFirstInServer,
  namesList,
  partyRows,
  podium,
  podiumFooter,
  starsOnTrackText,
} from './quest';

const user = (name: string): PublicUser => ({ id: name, name, avatarUrl: '' });
const entry = (name: string, status: 'won' | 'failed', rank: number | null): DailyLeaderboardEntry => ({
  rank,
  user: user(name),
  status,
  result: null,
});

function board(overrides: Partial<DailyLeaderboard> = {}): DailyLeaderboard {
  return {
    number: 7,
    date: '2026-12-07',
    scope: 'guild',
    revealed: true,
    entries: [],
    me: null,
    playing: [],
    serverStreak: { days: 0, since: null, wonToday: false },
    ...overrides,
  };
}

describe('party', () => {
  const b = board({ entries: [entry('kai', 'won', 1), entry('me', 'won', 2), entry('lou', 'failed', 3)], playing: [user('sam')] });

  it('lists finished friends first, then who is playing, without you', () => {
    expect(partyRows(b, 'me').map((r) => [r.user.name, r.state])).toEqual([
      ['kai', 'clear'],
      ['lou', 'missed'],
      ['sam', 'playing'],
    ]);
  });

  it('says who cleared it', () => {
    expect(clearedLine(partyRows(b, 'me'))).toBe("kai already cleared today's quest");
    expect(clearedLine(partyRows(b, null))).toBe("kai and me already cleared today's quest");
    expect(clearedLine([])).toBeNull();
    expect(clearedCount(partyRows(b, null))).toBe('2 friends cleared it');
    expect(clearedCount([])).toBeNull();
  });

  it('joins names in plain English', () => {
    expect(namesList([])).toBe('');
    expect(namesList(['kai'])).toBe('kai');
    expect(namesList(['kai', 'mira', 'lou'])).toBe('kai, mira and lou');
    expect(namesList(['a', 'b', 'c', 'd', 'e'])).toBe('a, b and 3 more');
  });
});

describe('isFirstInServer', () => {
  it('is true only on an empty server board with no streak', () => {
    expect(isFirstInServer(board())).toBe(true);
    expect(isFirstInServer(board({ scope: 'global', serverStreak: null }))).toBe(false);
    expect(isFirstInServer(board({ playing: [user('sam')] }))).toBe(false);
    expect(isFirstInServer(board({ serverStreak: { days: 3, since: '2026-12-04', wonToday: false } }))).toBe(false);
    expect(isFirstInServer(undefined)).toBe(false);
  });
});

describe('starsOnTrackText', () => {
  it('counts down to the next lost star', () => {
    expect(starsOnTrackText({ stars: 3, movesLeft: 11 })).toBe('11 moves left for 3 stars');
    expect(starsOnTrackText({ stars: 1, movesLeft: 1 })).toBe('1 move left for 1 star');
    expect(starsOnTrackText({ stars: 0, movesLeft: 0 })).toBe('No stars left. Win anyway!');
  });
});

describe('podium', () => {
  it('draws 2nd, 1st, 3rd and leaves out misses and hidden rows', () => {
    const entries = [entry('kai', 'won', 1), entry('you', 'won', 2), entry('mira', 'won', 3), entry('lou', 'won', 4)];
    expect(podium(entries).map((p) => [p.place, p.entry.user.name])).toEqual([
      [2, 'you'],
      [1, 'kai'],
      [3, 'mira'],
    ]);
    expect(podium([entry('kai', 'won', 1), entry('lou', 'failed', 2)]).map((p) => p.place)).toEqual([1]);
    expect(podium([entry('kai', 'won', null)])).toEqual([]);
  });

  it('mentions misses and people still playing', () => {
    const b = board({ entries: [entry('kai', 'won', 1), entry('lou', 'failed', 2)], playing: [user('sam'), user('ada')] });
    expect(podiumFooter(b, 'kai')).toBe('lou missed · sam and ada are still playing');
    expect(podiumFooter(board(), null)).toBe('');
  });
});

describe('budgetTicks', () => {
  it('marks used moves and where stars drop', () => {
    const ticks = budgetTicks(26, 60, [25, 40]);
    expect(ticks).toHaveLength(60);
    expect(ticks.filter((t) => t.used)).toHaveLength(26);
    expect(ticks.flatMap((t, i) => (t.starLine ? [i] : []))).toEqual([25, 40]);
  });
});
