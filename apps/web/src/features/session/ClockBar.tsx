import { useLingui } from '@lingui/react/macro';
import { WifiOffIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Clock } from '@/ui/kit/Clock';
import type { PieceColor } from '@/ui/kit/PlayerChip';

export interface ClockReading {
  ms: number;
  running: boolean;
  since: number;
}

/**
 * The slim seat bar right above or below the board (Clock position "next to the board"): piece color,
 * name and the clock in big digits, glowing while it's this side's move. `extra` sits before the clock ("+30 s").
 */
export function ClockBar({
  name,
  color,
  clock,
  lowMs,
  active,
  away,
  subtitle,
  extra,
  style,
  className,
}: {
  name: string;
  color?: PieceColor;
  clock: ClockReading | null;
  lowMs: number;
  active: boolean;
  away?: boolean;
  /** A short second line (a team's job in Hand and brain). */
  subtitle?: ReactNode;
  extra?: ReactNode;
  /** May set `--glow` (the turn glow, default the primary color) and `--tint` (a bar at the left with `className`). */
  style?: CSSProperties;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <div
      style={style}
      data-active={active || undefined}
      className={cn(
        'flex h-12 min-w-0 items-center gap-2 rounded-[14px] border-3 border-ink bg-card py-1 pr-1 pl-2.5 [--glow:var(--primary)]',
        'shadow-[0_4px_0_var(--ink)] transition-shadow data-active:shadow-[0_4px_0_var(--ink),0_0_0_3px_var(--glow),0_0_22px_color-mix(in_oklab,var(--glow)_35%,transparent)]',
        className,
      )}
    >
      {color && (
        <span
          role="img"
          aria-label={color === 'white' ? t`plays White` : t`plays Black`}
          className={cn('size-3 shrink-0 rounded-full ring-2', color === 'white' ? 'bg-white ring-ink' : 'bg-ink ring-white/60')}
        />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="arcade-label truncate text-sm leading-tight">{name}</span>
        {subtitle && <span className="truncate text-[11px] leading-tight font-bold text-muted-foreground">{subtitle}</span>}
      </span>
      {away && <WifiOffIcon className="size-4 shrink-0 text-warning" aria-label={t`Away`} />}
      {extra}
      {clock && (
        <Clock
          ms={clock.ms}
          running={clock.running}
          since={clock.since}
          lowMs={lowMs}
          className="h-[2.375rem] min-w-[5.5rem] rounded-[10px] px-2 text-[26px] [&>svg]:hidden"
        />
      )}
    </div>
  );
}
