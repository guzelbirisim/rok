import type { SessionView } from '@chessdc/shared';
import { UserPlusIcon } from 'lucide-react';
import { createContext, useContext } from 'react';
import { cn } from '@/lib/utils';
import { Clock } from '@/ui/kit/Clock';
import { type PieceColor, PlayerCard } from '@/ui/kit/PlayerChip';
import { type Tint, tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import type { SeatProps } from '../modes/types';
import { clockAtReceipt } from './clockMath';

export interface SeatContextValue {
  session: SessionView;
  receivedAt: number;
  offset: number;
  /** Seats whose turn it is. */
  active: string[];
  seatColor?: (seatId: string) => PieceColor | undefined;
  teamTint: (team: string) => Tint;
}

const SeatContext = createContext<SeatContextValue | null>(null);
export const SeatProvider = SeatContext.Provider;

const PALETTE: readonly Tint[] = ['sky', 'coral', 'mint', 'grape', 'yellow', 'pink'];

/** Default team accents: a palette by the order teams first appear in the seats. */
export function defaultTeamTint(session: Pick<SessionView, 'seats'>): (team: string) => Tint {
  const teams = [...new Set(session.seats.map((s) => s.team))];
  return (team) => PALETTE[Math.max(0, teams.indexOf(team)) % PALETTE.length]!;
}

const LOW_MS = 20_000;

/** One seat: avatar, name, clock (server-time corrected), turn glow, connection and team accent. */
export function Seat({ seatId, size = 'md', className }: SeatProps) {
  const ctx = useContext(SeatContext);
  if (!ctx) throw new Error('Seat must be rendered inside the session screen');
  const { session, receivedAt, offset, active } = ctx;
  const seat = session.seats.find((s) => s.id === seatId);
  if (!seat) return null;
  const tint = ctx.teamTint(seat.team);
  const reading = session.clocks?.[seat.clock];
  const ms = reading && clockAtReceipt(reading.remainingMs, reading.running, receivedAt, session.serverNow, offset);
  // Compact clocks drop the min width and timer icon so the name keeps room in PiP and corners.
  const clock =
    reading && ms !== undefined ? (
      <Clock
        ms={ms}
        running={reading.running}
        lowMs={LOW_MS}
        size={size === 'sm' ? 'sm' : 'md'}
        className={size === 'sm' ? 'h-6 min-w-0 rounded-lg px-1.5 text-sm [&>svg]:hidden' : undefined}
      />
    ) : null;
  const isActive = active.includes(seatId);
  const isYou = session.yourSeats.includes(seatId);

  if (!seat.user) {
    return (
      <div
        style={tintStyle(tint)}
        title="Open seat"
        className={cn(
          'flex min-w-0 items-center rounded-2xl border-2 border-dashed border-(--tint)/50 whitespace-nowrap text-muted-foreground',
          size === 'sm' ? 'h-8 gap-1.5 rounded-xl px-2' : 'h-14 gap-3 px-3',
          className,
        )}
      >
        <UserPlusIcon className={cn('shrink-0 text-(--tint)', size === 'sm' ? 'size-4' : 'size-5')} aria-hidden />
        <span className="min-w-0 truncate font-display text-sm font-semibold">{seat.label}</span>
        {size !== 'sm' && <span className="ml-auto text-sm">Open seat</span>}
      </div>
    );
  }

  const connection = seat.connected ? 'online' : 'away';
  if (size === 'sm') {
    return (
      <div
        style={tintStyle(tint)}
        data-active={isActive || undefined}
        title={seat.user.name}
        className={cn(
          'flex h-8 min-w-0 items-center gap-1.5 rounded-xl border-l-4 border-(--tint) bg-card py-1 pr-1 pl-1.5 whitespace-nowrap ring-2 ring-transparent data-active:ring-primary/70',
          className,
        )}
      >
        <UserAvatar user={seat.user} size="xs" connection={connection} />
        <span className="min-w-[3.5ch] flex-1 truncate font-display text-sm font-semibold">{seat.user.name}</span>
        {clock}
      </div>
    );
  }

  return (
    <div style={tintStyle(tint)} className={cn('relative', className)}>
      <PlayerCard
        user={seat.user}
        color={ctx.seatColor?.(seatId)}
        connection={connection}
        active={isActive}
        clock={clock}
        subtitle={seat.connected ? (isYou ? 'You' : seat.label) : 'Away'}
        className={cn('border-l-4 border-(--tint)', isActive && 'shadow-[0_0_24px_-6px_var(--tint)]')}
      />
    </div>
  );
}
