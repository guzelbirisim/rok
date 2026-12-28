import { useLingui } from '@lingui/react/macro';
import { WifiOffIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Clock } from '@/ui/kit/Clock';
import { type PieceColor, SideMark } from '@/ui/kit/PlayerChip';
import { TURN_CUE_GLOW, TURN_OTHER_CARD, type TurnCue, TurnCueRing, TurnCueText, turnCueCard } from '@/ui/kit/TurnCue';

export interface ClockReading {
  ms: number;
  running: boolean;
  since: number;
}

/**
 * The slim seat bar right above or below the board (Clock position "next to the board"): piece color,
 * name and the clock in big digits. On turn it gets a thin outline; `cue` (the viewer's own turn) lights it up.
 * `extra` sits before the clock ("+30 s").
 */
export function ClockBar({
  name,
  rating,
  color,
  clock,
  lowMs,
  active,
  yours,
  cue,
  away,
  subtitle,
  extra,
  style,
  className,
}: {
  name: string;
  /** "1240", after the name in rated games. */
  rating?: string;
  color?: PieceColor;
  clock: ClockReading | null;
  lowMs: number;
  active: boolean;
  /** Whether this is the viewer's own seat: only their running clock is lime. */
  yours: boolean;
  /** The viewer's turn, shown on their own bar. */
  cue?: TurnCue | null;
  away?: boolean;
  /** A short second line (a team's job in Hand and brain). */
  subtitle?: ReactNode;
  extra?: ReactNode;
  /** May set `--tint` (a bar at the left with `className`). */
  style?: CSSProperties;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <div
      style={style}
      data-active={active || undefined}
      className={cn(
        'flex h-12 min-w-0 items-center gap-2 rounded-[14px] border-3 border-ink bg-card py-1 pr-1 pl-2.5',
        'shadow-[0_4px_0_var(--ink)] transition-shadow',
        cue ? [turnCueCard(cue), TURN_CUE_GLOW] : TURN_OTHER_CARD,
        className,
      )}
    >
      {cue && <TurnCueRing cue={cue} />}
      {color && <SideMark color={color} />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-1.5 leading-tight">
          <span className="arcade-label truncate text-sm leading-tight">{name}</span>
          {rating && <span className="shrink-0 text-xs font-bold text-muted-foreground tabular-nums">{rating}</span>}
        </span>
        {(cue || subtitle) && (
          <span className="truncate text-[11px] leading-tight font-bold text-muted-foreground">
            {cue ? <TurnCueText kind={cue.kind} /> : subtitle}
          </span>
        )}
      </span>
      {away && <WifiOffIcon className="size-4 shrink-0 text-warning" aria-label={t`Away`} />}
      {extra}
      {clock && (
        <Clock
          ms={clock.ms}
          running={clock.running}
          since={clock.since}
          lowMs={lowMs}
          yours={yours}
          className="h-[2.375rem] min-w-[5.5rem] rounded-[10px] px-2 text-[26px] [&>svg]:hidden"
        />
      )}
    </div>
  );
}
