import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { type Connection, UserAvatar } from './UserAvatar';

export type PieceColor = 'white' | 'black';

interface PlayerLike {
  name: string;
  avatarUrl: string;
}

function ColorDot({ color }: { color: PieceColor }) {
  return (
    <span
      role="img"
      aria-label={`plays ${color}`}
      className={cn(
        'inline-block size-3 shrink-0 rounded-full ring-2',
        color === 'white' ? 'bg-white ring-white/30' : 'bg-zinc-900 ring-white/40',
      )}
    />
  );
}

export interface PlayerChipProps {
  user: PlayerLike;
  color?: PieceColor;
  connection?: Connection;
  className?: string;
}

/** Small inline player: avatar, name, piece color. */
export function PlayerChip({ user, color, connection, className }: PlayerChipProps) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2 rounded-full bg-surface-2 py-1 pr-3 pl-1', className)}>
      <UserAvatar user={user} size="xs" connection={connection} />
      <span className="truncate font-semibold">{user.name}</span>
      {color && <ColorDot color={color} />}
    </span>
  );
}

export interface PlayerCardProps {
  user: PlayerLike;
  color?: PieceColor;
  connection?: Connection;
  /** Usually a `<Clock />`. */
  clock?: ReactNode;
  /** Second line: rating, material, "thinking...". */
  subtitle?: ReactNode;
  /** Highlight when it's this player's turn. */
  active?: boolean;
  className?: string;
}

/** Player row for game screens: avatar, name, color, connection and a clock slot on the right. Slimmer in picture-in-picture. */
export function PlayerCard({ user, color, connection, clock, subtitle, active, className }: PlayerCardProps) {
  const compact = useIsCompact();
  return (
    <div
      data-active={active || undefined}
      className={cn(
        'flex min-w-0 items-center rounded-2xl bg-card ring-2 ring-transparent transition-[box-shadow,background-color] data-active:bg-surface-2 data-active:ring-primary/70',
        compact ? 'gap-1.5 rounded-xl px-1.5 py-1' : 'gap-3 px-2.5 py-2',
        connection === 'offline' && 'opacity-70',
        className,
      )}
    >
      <UserAvatar user={user} size={compact ? 'xs' : 'md'} connection={connection} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn('truncate font-display leading-tight font-semibold', compact ? 'text-sm' : 'text-lg')}>{user.name}</span>
          {color && <ColorDot color={color} />}
        </span>
        {subtitle && !compact && <span className="truncate text-sm text-muted-foreground">{subtitle}</span>}
      </div>
      {clock}
    </div>
  );
}
