import { useLingui } from '@lingui/react/macro';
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
  const { t } = useLingui();
  return (
    <span
      role="img"
      aria-label={color === 'white' ? t`plays White` : t`plays Black`}
      className={cn('inline-block size-3 shrink-0 rounded-full ring-2', color === 'white' ? 'bg-white ring-ink' : 'bg-ink ring-white/60')}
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
    <span className={cn('inline-flex min-w-0 items-center gap-2 rounded-[12px] border-3 border-ink bg-card py-0.5 pr-3 pl-0.5', className)}>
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
        'flex min-w-0 items-center border-3 border-ink bg-card transition-[box-shadow] data-active:shadow-[0_0_0_3px_var(--primary),0_0_24px_rgb(184_255_60/0.25)]',
        compact ? 'gap-1.5 rounded-[10px] px-1.5 py-1' : 'gap-3 rounded-[18px] px-2.5 py-2',
        connection === 'offline' && 'opacity-70',
        className,
      )}
    >
      <UserAvatar user={user} size={compact ? 'xs' : 'md'} connection={connection} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn('truncate font-display leading-tight', compact ? 'text-sm' : 'text-lg')}>{user.name}</span>
          {color && <ColorDot color={color} />}
        </span>
        {subtitle && !compact && <span className="truncate text-sm text-muted-foreground">{subtitle}</span>}
      </div>
      {clock}
    </div>
  );
}
