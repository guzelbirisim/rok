import { CircleUserRound, Dices, GraduationCap, type LucideIcon, Swords, Target } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Other sections that light this item up ('You' covers games, settings and profiles). */
  also?: readonly string[];
  /** A small label on the item, e.g. 'Experimental'. */
  chip?: string;
}

/** Main destinations, shared by the top bar and the bottom tab bar. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/daily', label: 'Quest', icon: Target },
  { href: '/play', label: 'Play', icon: Swords, also: ['/computer', '/tournaments', '/s'] },
  { href: '/chaos', label: 'Chaos', icon: Dices, chip: 'Experimental' },
  { href: '/learn', label: 'Learn', icon: GraduationCap },
  { href: '/profile', label: 'You', icon: CircleUserRound, also: ['/games', '/settings', '/u', '/leaderboard'] },
];

const inSection = (section: string, pathname: string) => pathname === section || pathname.startsWith(`${section}/`);

/** Whether `pathname` belongs to the menu item. */
export function isNavActive(item: NavItem, pathname: string): boolean {
  return inSection(item.href, pathname) || (item.also?.some((s) => inSection(s, pathname)) ?? false);
}
