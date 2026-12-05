import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { DailyServerStreak } from '@rok/shared';

/** Your own row when it isn't among the top entries, to show under them; null when it's already listed or you have none. */
export function meBelow<T extends { user: { id: string } }>(entries: readonly T[], me: T | null): T | null {
  return me && !entries.some((e) => e.user.id === me.user.id) ? me : null;
}

/** "Someone here has cleared the quest every day since 22 November." */
export function serverStreakText(i18n: I18n, streak: DailyServerStreak): string {
  if (streak.days === 0 || !streak.since) return i18n._(msg`Nobody here has a streak going yet. Clear today's quest to start one!`);
  // en-GB for English: "22 November", the order the copy was written for.
  const since = new Date(`${streak.since}T00:00:00Z`).toLocaleDateString(i18n.locale === 'en' ? 'en-GB' : i18n.locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  if (streak.days === 1)
    return streak.wonToday
      ? i18n._(msg`Someone here cleared today's quest. Clear tomorrow's to keep it going!`)
      : i18n._(msg`Someone here cleared the quest on ${since}.`);
  return i18n._(msg`Someone here has cleared the quest every day since ${since}.`);
}
