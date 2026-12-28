import { describe, expect, it } from 'vitest';
import { i18nIn } from '@/lib/i18n/testing';
import { meBelow, serverStreakText } from './board';

const en = await i18nIn('en');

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
    expect(serverStreakText(en, { days: 12, since: '2026-11-22', playedToday: true })).toBe(
      'Someone here has played the quest every day since 22 November.',
    );
  });

  it('encourages a server without a streak', () => {
    expect(serverStreakText(en, { days: 0, since: null, playedToday: false })).toContain('start one');
    expect(serverStreakText(en, { days: 1, since: '2026-12-04', playedToday: true })).toContain('keep it going');
  });
});
