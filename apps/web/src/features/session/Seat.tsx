import { useLingui } from '@lingui/react/macro';
import type { SessionView } from '@rok/shared';
import { UserPlusIcon } from 'lucide-react';
import { type CSSProperties, createContext, useContext } from 'react';
import { cn } from '@/lib/utils';
import { Clock } from '@/ui/kit/Clock';
import { type PieceColor, PlayerCard, SideMark } from '@/ui/kit/PlayerChip';
import { TURN_CUE_GLOW, type TurnCue, TurnCueRing, TurnCueText, turnCueCard } from '@/ui/kit/TurnCue';
import { TINTS, type Tint } from '@/ui/kit/tints';
import type { SeatProps } from '../modes/types';
import { ClockBar } from './ClockBar';
import { clockAtReceipt } from './clockMath';
import { GiveTimeButton } from './GiveTimeButton';
import { seatLine } from './seatLine';

export interface SeatContextValue {
  session: SessionView;
  receivedAt: number;
  offset: number;
  /** Seats whose turn it is. */
  active: string[];
  seatColor?: (seatId: string) => PieceColor | undefined;
  teamTint: (team: string) => Tint;
  /** "+30 s" sits by the opponent's clock; false when the wide screen's button column has it instead. */
  giveTimeInSeat: boolean;
  /** Ratings to show by the names, by user id. */
  ratings: Record<string, string>;
  /** The viewer's turn cue; the viewer's own active seat shows it. */
  cue: TurnCue | null;
}

const SeatContext = createContext<SeatContextValue | null>(null);
export const SeatProvider = SeatContext.Provider;

/** The seat context, for screen parts that show a seat's clock outside a card (the reconnecting overlay). */
export function useSeatContext(): SeatContextValue {
  const ctx = useContext(SeatContext);
  if (!ctx) throw new Error('Seat must be rendered inside the session screen');
  return ctx;
}

const PALETTE: readonly Tint[] = ['green', 'pink', 'sky', 'yellow', 'orange', 'blue'];

/** Default team accents: a palette by the order teams first appear in the seats. */
export function defaultTeamTint(session: Pick<SessionView, 'seats'>): (team: string) => Tint {
  const teams = [...new Set(session.seats.map((s) => s.team))];
  return (team) => PALETTE[Math.max(0, teams.indexOf(team)) % PALETTE.length]!;
}

export const LOW_MS = 20_000;

/**
 * A seat's clock as the server read it, corrected for transit time, and the device time it was true
 * (`since`, the view's arrival): undefined for untimed games.
 */
export function useSeatClock(seatId: string): { ms: number; running: boolean; since: number } | undefined {
  const { session, receivedAt, offset } = useSeatContext();
  const seat = session.seats.find((s) => s.id === seatId);
  const reading = seat && session.clocks?.[seat.clock];
  if (!reading) return undefined;
  return {
    ms: clockAtReceipt(reading.remainingMs, reading.running, receivedAt, session.serverNow, offset),
    running: reading.running,
    since: receivedAt,
  };
}

const CLOCK_SIZES = {
  sm: 'h-6 min-w-0 rounded-lg border-2 px-1.5 text-sm [&>svg]:hidden',
  md: '[&>svg]:hidden',
  // Beside the board the column is too narrow for a name and the big clock in one row: the clock takes its own row.
  lg: 'h-14 min-w-24 px-2.5 text-[32px] [&>svg]:hidden @max-[22rem]:w-full @max-[22rem]:basis-full @max-[22rem]:justify-center',
  // The bar draws its own clock (ClockBar).
  bar: '',
  // Plain digits on the tile; the tile itself turns the team color while it runs.
  tile: 'h-auto min-w-0 border-0 bg-transparent px-0 text-lg data-running:bg-transparent data-running:text-ink [&>svg]:hidden',
} as const;

/** One seat: avatar, name, clock (server-time corrected), turn glow, connection and team accent. */
export function Seat({ seatId, size = 'md', title, subtitle, bar, noClock, className }: SeatProps) {
  const { t, i18n } = useLingui();
  const ctx = useSeatContext();
  const clockReading = useSeatClock(seatId);
  const { session, active } = ctx;
  const seat = session.seats.find((s) => s.id === seatId);
  if (!seat) return null;
  const tint = ctx.teamTint(seat.team);
  const isActive = active.includes(seatId);
  const isYou = session.yourSeats.includes(seatId);
  // The cue goes on the viewer's own seat while it's up to them (a Hand and brain brain who already picked waits).
  const cue = isYou && isActive ? ctx.cue : null;
  const style = { '--tint': TINTS[tint] } as CSSProperties;
  const giveTime = ctx.giveTimeInSeat && session.giveTimeTo === seat.clock && !!clockReading;
  const clock =
    clockReading && !noClock ? (
      <Clock
        ms={clockReading.ms}
        running={clockReading.running}
        since={clockReading.since}
        lowMs={LOW_MS}
        yours={isYou}
        size={size === 'sm' || size === 'tile' ? 'sm' : 'md'}
        className={CLOCK_SIZES[size]}
      />
    ) : null;
  const name = title ?? (isYou ? t`You` : (seat.user?.name ?? seat.label));
  const rating = seat.user ? ctx.ratings[seat.user.id] : undefined;
  const color = ctx.seatColor?.(seatId);
  const line =
    subtitle ?? seatLine({ color, active: isActive, you: isYou, connected: !seat.user || seat.connected, label: seat.label }, i18n);

  if (size === 'bar') {
    return (
      <ClockBar
        name={seat.user ? name : t`Open seat`}
        rating={rating}
        color={color}
        clock={clockReading ?? null}
        lowMs={LOW_MS}
        yours={isYou}
        active={isActive}
        cue={cue}
        away={!!seat.user && !seat.connected}
        // Spectators get the side in words too ("White · to move"): they have no "You" to go by.
        subtitle={subtitle ?? (session.yourSeats.length === 0 ? line : undefined)}
        extra={giveTime && <GiveTimeButton sessionId={session.id} className="h-8" />}
        style={style}
        className={cn(bar && 'border-l-8 border-l-(--tint)', !seat.user && 'border-dashed opacity-70', className)}
      />
    );
  }

  if (size === 'tile') {
    return (
      <div
        style={style}
        data-active={isActive || undefined}
        title={seat.user?.name ?? t`Open seat`}
        className={cn(
          'flex min-w-0 flex-col items-center gap-1 rounded-[14px] border-3 border-ink bg-card px-1.5 pt-1.5 pb-2 shadow-[0_4px_0_var(--ink)] transition-colors',
          cue ? [turnCueCard(cue), TURN_CUE_GLOW] : 'data-active:bg-(--tint) data-active:text-ink',
          !seat.user && 'border-dashed opacity-70',
          className,
        )}
      >
        {cue && <TurnCueRing cue={cue} />}
        <span className="flex w-full min-w-0 items-center justify-center gap-1">
          {seat.user && color && <SideMark color={color} size="xs" />}
          <span className="arcade-label min-w-0 truncate text-center text-[11px] leading-tight">
            {seat.user ? name : t({ message: 'Open', context: 'empty seat' })}
          </span>
        </span>
        {!noClock && (clock ?? <span className="font-display text-lg leading-none">-</span>)}
        <span className="h-2 w-8 rounded-full border-2 border-ink bg-(--tint)" aria-hidden />
      </div>
    );
  }

  if (!seat.user) {
    return (
      <div
        style={style}
        title={t`Open seat`}
        className={cn(
          'flex min-w-0 items-center rounded-[18px] border-3 border-dashed border-(--tint)/60 whitespace-nowrap text-muted-foreground',
          size === 'sm' ? 'h-8 gap-1.5 rounded-[10px] border-2 px-2' : 'h-16 gap-3 px-3',
          className,
        )}
      >
        <UserPlusIcon className={cn('shrink-0 text-(--tint)', size === 'sm' ? 'size-4' : 'size-5')} aria-hidden />
        <span className="arcade-label min-w-0 truncate text-xs">{seat.label}</span>
        {size !== 'sm' && <span className="ml-auto text-sm font-semibold">{t`Open seat`}</span>}
      </div>
    );
  }

  const connection = seat.connected ? 'online' : 'away';
  if (size === 'sm') {
    return (
      <div
        style={style}
        data-active={isActive || undefined}
        title={seat.user.name}
        className={cn(
          // The turn ring is drawn inside the border: picture-in-picture's column clips anything outside it.
          'flex h-8 min-w-0 items-center gap-1 rounded-[10px] border-2 border-ink bg-card py-1 pr-1 pl-1 whitespace-nowrap',
          !cue && 'data-active:border-t-white/60 data-active:border-r-white/60 data-active:border-b-white/60',
          !cue && !bar && 'data-active:border-l-white/60',
          bar && 'border-l-6 border-l-(--tint)',
          cue && turnCueCard(cue),
          className,
        )}
      >
        {color && <SideMark color={color} size="xs" />}
        <span className="arcade-label min-w-[3.5ch] flex-1 truncate pl-0.5 text-xs">{cue ? <TurnCueText kind={cue.kind} /> : name}</span>
        {clock}
      </div>
    );
  }

  return (
    <div style={style} className={cn('relative min-w-0', size === 'lg' && '@container', className)}>
      <PlayerCard
        user={{ name, avatarUrl: seat.user.avatarUrl }}
        rating={rating}
        color={color}
        connection={connection}
        active={isActive}
        cue={cue}
        clock={
          // Pinned to the clock's top edge: the second line keeps its room for the color and whose move it is,
          // and the card stays the same height, so the board never pays for it. md and lg only: PiP and partner boards use sm.
          giveTime && clock ? (
            <span className={cn('relative shrink-0', size === 'lg' && '@max-[22rem]:basis-full')}>
              {clock}
              <GiveTimeButton sessionId={session.id} className="absolute -top-4 right-0 z-10 h-6 rounded-lg px-1.5 text-[11px]" />
            </span>
          ) : (
            clock
          )
        }
        subtitle={line}
        className={cn(
          cue
            ? 'shadow-[0_6px_0_var(--ink),0_0_0_3px_var(--primary),0_0_30px_color-mix(in_oklab,var(--primary)_55%,transparent)]'
            : 'shadow-[0_6px_0_var(--ink)] data-active:shadow-[0_6px_0_var(--ink),0_0_0_2px_rgb(255_255_255/0.55)]',
          size === 'lg' && 'px-3.5 py-3 @max-[22rem]:flex-wrap',
          bar && 'border-l-[10px] border-l-(--tint)',
        )}
      />
    </div>
  );
}
