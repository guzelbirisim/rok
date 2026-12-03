import type { IllustrationName } from '@/assets/illustrations';
import type { Tint } from '@/ui/kit/tints';

export interface ModeEntry {
  href: string;
  title: string;
  subtitle: string;
  illustration: IllustrationName;
  tint: Tint;
  tag?: string;
}

export const SOLO_MODES: readonly ModeEntry[] = [
  { href: '/daily', title: 'Daily challenge', subtitle: 'Win from the same spot as everyone', illustration: 'calendar', tint: 'daily' },
  {
    href: '/computer',
    title: 'Play the computer',
    subtitle: 'Practice at 8 levels, comfy to scary',
    illustration: 'robot',
    tint: 'computer',
  },
  {
    href: '/tournaments',
    title: 'Tournaments',
    subtitle: 'Arena and Round robin with the room',
    illustration: 'trophy',
    tint: 'tournament',
  },
];

export const PARTY_MODES: readonly ModeEntry[] = [
  {
    href: '/play?mode=fourplayer',
    title: '4 Player Chess',
    subtitle: 'Four armies, one big board',
    illustration: 'fourLeafClover',
    tint: 'fourplayer',
    tag: '4P',
  },
  {
    href: '/play?mode=bughouse',
    title: 'Bughouse',
    subtitle: 'Two boards, pass captures to your partner',
    illustration: 'handshake',
    tint: 'bughouse',
    tag: '2v2',
  },
  {
    href: '/play?mode=handbrain',
    title: 'Hand and brain',
    subtitle: 'One picks the piece, the other moves it',
    illustration: 'brain',
    tint: 'handbrain',
    tag: '2v2',
  },
  {
    href: '/play?mode=vote',
    title: 'Vote chess',
    subtitle: 'Your team votes on every move',
    illustration: 'ballotBox',
    tint: 'vote',
    tag: 'Team',
  },
];
