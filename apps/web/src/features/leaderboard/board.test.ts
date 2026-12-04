import { describe, expect, it } from 'vitest';
import { meBelow, serverStreakText } from './board';

describe('meBelow', () => {
  const row = (id: string) => ({ user: { id } });

  it('adds your row only when the top list misses it', () => {
    expect(meBelow([row('a'), row('b')], row('z'))).toEqual(row('z'));
    expect(meBelow([row('a'), row('b')], row('b'))).toBeNull();
    expect(meBelow([row('a')], null)).toBeNull();
  });
});

describe('serverStreakText', () => {
  it('names the first day of the run', () => {
    expect(serverStreakText({ days: 12, since: '2026-11-22', wonToday: true })).toBe(
      'Someone here has cleared the quest every day since 22 November.',
    );
  });

  it('encourages a server without a streak', () => {
    expect(serverStreakText({ days: 0, since: null, wonToday: false })).toContain('start one');
    expect(serverStreakText({ days: 1, since: '2026-12-04', wonToday: true })).toContain('keep it going');
  });
});
