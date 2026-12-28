import { useLingui } from '@lingui/react/macro';
import { ChessKingIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { type TurnCue, TurnCueRing, TurnCueText, turnCueCard } from './TurnCue';
import { type Connection, UserAvatar } from './UserAvatar';

export type PieceColor = 'white' | 'black';

interface PlayerLike {
  name: string;
  avatarUrl: string;
}

const MARK_SIZES = {
  xs: 'size-3.5 rounded-[4px] border-[1.5px]',
  sm: 'size-[18px] rounded-[6px] border-2',
  md: 'size-[22px] rounded-[7px] border-2',
} as const;

/**
 * Which side a player is on: a king in their piece color on a chip of that color, so White and Black
 * read at a glance next to any name (clock bars, seat cards, replays, minis). Screen readers hear "plays White".
 */
export function SideMark({ color, size = 'md', className }: { color: PieceColor; size?: keyof typeof MARK_SIZES; className?: string }) {
  const { t } = useLingui();
  const white = color === 'white';
  const label = white ? t`plays White` : t`plays Black`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-grid shrink-0 place-items-center',
        MARK_SIZES[size],
        white ? 'border-ink bg-white text-ink' : 'border-white/70 bg-ink text-white',
        className,
      )}
    >
      <ChessKingIcon aria-hidden className="size-[82%]" strokeWidth={2.5} fill={white ? '#fff' : 'var(--ink)'} />
    </span>
  );
}

export interface PlayerChipProps {
  user: PlayerLike;
  color?: PieceColor;
  connection?: Connection;
  className?: string;
}

/** Small inline player: avatar, piece color, name. */
export function PlayerChip({ user, color, connection, className }: PlayerChipProps) {
  return (
    <span
      className={cn('inline-flex min-w-0 items-center gap-1.5 rounded-[12px] border-3 border-ink bg-card py-0.5 pr-3 pl-0.5', className)}
    >
      <UserAvatar user={user} size="xs" connection={connection} />
      {color && <SideMark color={color} size="sm" />}
      <span className="truncate font-semibold">{user.name}</span>
    </span>
  );
}

export interface PlayerCardProps {
  user: PlayerLike;
  /** "1240", after the name in rated games. */
  rating?: string;
  color?: PieceColor;
  connection?: Connection;
  /** Usually a `<Clock />`. */
  clock?: ReactNode;
  /** Second line: rating, material, "thinking...". */
  subtitle?: ReactNode;
  /** Highlight when it's this player's turn: a thin outline. */
  active?: boolean;
  /** The viewer's own turn: the card lights up lime and says so (see `TurnCue`). */
  cue?: TurnCue | null;
  className?: string;
}

/** Player row for game screens: avatar, name, color, connection and a clock slot on the right. Slimmer in picture-in-picture. */
export function PlayerCard({ user, rating, color, connection, clock, subtitle, active, cue, className }: PlayerCardProps) {
  const compact = useIsCompact();
  return (
    <div
      data-active={active || undefined}
      className={cn(
        'flex min-w-0 items-center border-3 border-ink bg-card transition-[box-shadow]',
        cue
          ? [turnCueCard(cue), 'shadow-[0_0_0_3px_var(--primary),0_0_28px_color-mix(in_oklab,var(--primary)_55%,transparent)]']
          : 'data-active:shadow-[0_0_0_2px_rgb(255_255_255/0.55)]',
        compact ? 'gap-1.5 rounded-[10px] px-1.5 py-1' : 'gap-3 rounded-[18px] px-2.5 py-2',
        connection === 'offline' && 'opacity-70',
        className,
      )}
    >
      {cue && <TurnCueRing cue={cue} />}
      <UserAvatar user={user} size={compact ? 'xs' : 'md'} connection={connection} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          {color && <SideMark color={color} size={compact ? 'xs' : 'md'} />}
          <span className={cn('truncate font-display leading-tight', compact ? 'text-sm' : 'text-lg')}>
            {cue && compact ? <TurnCueText kind={cue.kind} /> : user.name}
          </span>
          {rating && !compact && <span className="shrink-0 text-sm font-bold text-muted-foreground tabular-nums">{rating}</span>}
        </span>
        {(cue || subtitle) && !compact && (
          <span className="truncate text-sm text-muted-foreground">{cue ? <TurnCueText kind={cue.kind} /> : subtitle}</span>
        )}
      </div>
      {clock}
    </div>
  );
}
