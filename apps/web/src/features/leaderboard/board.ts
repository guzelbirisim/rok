import type { DailyServerStreak } from '@rok/shared';

/** Your own row when it isn't among the top entries, to show under them; null when it's already listed or you have none. */
export function meBelow<T extends { user: { id: string } }>(entries: readonly T[], me: T | null): T | null {
  return me && !entries.some((e) => e.user.id === me.user.id) ? me : null;
}

/** "Someone here has cleared the quest every day since 22 November." */
export function serverStreakText(streak: DailyServerStreak): string {
  if (streak.days === 0 || !streak.since) return "Nobody here has a streak going yet. Clear today's quest to start one!";
  const since = new Date(`${streak.since}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  if (streak.days === 1)
    return streak.wonToday
      ? "Someone here cleared today's quest. Clear tomorrow's to keep it going!"
      : `Someone here cleared the quest on ${since}.`;
  return `Someone here has cleared the quest every day since ${since}.`;
}
