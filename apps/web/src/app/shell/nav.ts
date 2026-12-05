import { CircleUserRound, Dices, GraduationCap, type LucideIcon, Swords, Target } from 'lucide-react';
import type { NavHome } from '@/stores/navHome';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Other sections that light this item up ('You' covers games, settings and profiles). */
  also?: readonly string[];
  /** A small label on the item, e.g. 'Beta', with a flask. */
  chip?: string;
  /** Live games of modes whose home is this tab light it up. */
  home?: NavHome;
}

/** Main destinations, shared by the top bar and the bottom tab bar. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/daily', label: 'Quest', icon: Target },
  { href: '/play', label: 'Play', icon: Swords, also: ['/computer', '/tournaments'], home: 'play' },
  { href: '/chaos', label: 'Chaos', icon: Dices, chip: 'Beta', home: 'chaos' },
  { href: '/learn', label: 'Learn', icon: GraduationCap },
  { href: '/profile', label: 'You', icon: CircleUserRound, also: ['/games', '/settings', '/u', '/leaderboard'] },
];

const inSection = (section: string, pathname: string) => pathname === section || pathname.startsWith(`${section}/`);

/**
 * Whether the menu item is the current one. `home` is the tab of the live game on screen (see
 * `useNavHome`); it wins over the path, which can't tell a Chaos duel from a classic game.
 */
export function isNavActive(item: NavItem, pathname: string, home: NavHome | null = null): boolean {
  if (home) return item.home === home;
  return inSection(item.href, pathname) || (item.also?.some((s) => inSection(s, pathname)) ?? false);
}
