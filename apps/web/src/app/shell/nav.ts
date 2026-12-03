import { CalendarDays, History, House, type LucideIcon, Smile, Swords } from 'lucide-react';
import type { Tint } from '@/ui/kit/tints';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  tint: Tint;
}

/** Main destinations, shared by the bottom tab bar and the side rail. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Home', icon: House, tint: 'green' },
  { href: '/play', label: 'Play', icon: Swords, tint: 'play' },
  { href: '/daily', label: 'Daily', icon: CalendarDays, tint: 'daily' },
  { href: '/games', label: 'Games', icon: History, tint: 'games' },
  { href: '/profile', label: 'Me', icon: Smile, tint: 'grape' },
];

/** Whether `pathname` is inside the section `href` ('/' only matches itself). */
export function isNavActive(href: string, pathname: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}
