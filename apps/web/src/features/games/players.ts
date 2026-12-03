import type { PlayerInfo } from '@chessdc/shared';
import { illustrations } from '@/assets/illustrations';

export interface PlayerVisual {
  name: string;
  /** Empty when there's no picture (the avatar shows initials). */
  avatarUrl: string;
  /** Short second line: rating, level, team members. */
  detail: string | null;
}

/** Name, picture and a short detail for any kind of player. */
export function playerVisual(p: PlayerInfo): PlayerVisual {
  switch (p.kind) {
    case 'user':
      return { name: p.user.name, avatarUrl: p.user.avatarUrl, detail: null };
    case 'ai':
      return { name: 'Computer', avatarUrl: illustrations.robot, detail: `Level ${p.level}` };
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

const MODE_LABELS: Record<string, string> = {
  handbrain: 'Hand and brain',
  vote: 'Vote chess',
  bughouse: 'Bughouse',
  fourplayer: '4-player',
};

/** Label for non-standard modes; null for plain chess. */
export function modeLabel(mode: string): string | null {
  return MODE_LABELS[mode] ?? null;
}
