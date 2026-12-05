import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { PlayerInfo } from '@rok/shared';
import { illustrations } from '@/assets/illustrations';

export interface PlayerVisual {
  name: string;
  /** Empty when there's no picture (the avatar shows initials). */
  avatarUrl: string;
  /** Short second line: rating, level, team members. */
  detail: string | null;
}

/** Name, picture and a short detail for any kind of player, in the page language (call it while rendering). */
export function playerVisual(p: PlayerInfo): PlayerVisual {
  switch (p.kind) {
    case 'user':
      return { name: p.user.name, avatarUrl: p.user.avatarUrl, detail: null };
    case 'ai': {
      const level = p.level;
      return { name: i18n._(msg`Computer`), avatarUrl: illustrations.robot, detail: i18n._(msg`Level ${level}`) };
    }
    case 'team':
      return { name: p.name, avatarUrl: p.members[0]?.avatarUrl ?? illustrations.people, detail: p.members.map((m) => m.name).join(' + ') };
    case 'external':
      return {
        name: p.name,
        avatarUrl: '',
        detail: [p.rating, p.site].filter((x) => x !== undefined && x !== '').join(' · ') || null,
      };
  }
}
