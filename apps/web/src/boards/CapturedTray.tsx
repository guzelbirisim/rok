import { TRAY_ORDER } from '@rok/rules';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { type TrayView, trayLabel } from './captureTrays';
import { PieceArt } from './Pocket';
import { FLIGHT_MS } from './pieceFlight';

/** Icon size in px: small enough for a card's second line, so the board never shrinks for it. */
const ICON_PX = 18;
/** A popping icon waits for its flight to land. */
const POP_DELAY = { animationDelay: `${FLIGHT_MS}ms` };
/** Black pieces get a thin light rim so they read on the dark cards. */
const DARK_RIM = '[filter:drop-shadow(0_0_1px_rgb(255_255_255/0.95))_drop-shadow(0_0_1px_rgb(255_255_255/0.6))]';

/**
 * The pieces a player has taken, grouped by type from pawns to queens with overlapping icons, and
 * their material lead as "+3". Picture-in-picture shows just the "+3".
 */
export function CapturedTray({ tray, className }: { tray: TrayView; className?: string }) {
  const { id, color, counts, lead, pop } = tray;
  const compact = useIsCompact();
  const plus = lead > 0 && <span className="text-xs font-extrabold text-foreground tabular-nums">+{lead}</span>;
  if (compact) {
    return (
      <span data-capture-tray={id} className={cn('inline-flex shrink-0 items-center', className)}>
        {plus}
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={trayLabel(counts, lead)}
      data-capture-tray={id}
      className={cn('inline-flex h-5 shrink-0 items-center gap-1', className)}
    >
      {TRAY_ORDER.filter((t) => counts[t] > 0).map((type) => (
        <span key={type} data-tray-piece={type} className={cn('flex items-center', color === 'black' && DARK_RIM)}>
          {Array.from({ length: counts[type] }, (_, i) => (
            // The outer box never moves, so a flight can aim at it while the icon inside is still popping.
            // biome-ignore lint/suspicious/noArrayIndexKey: icons of one type are interchangeable; the newest is the last
            <span key={i} className="-ml-2.5 block shrink-0 first:ml-0" style={{ width: ICON_PX, height: ICON_PX }}>
              {pop === type && i === counts[type] - 1 ? (
                <span className="block size-full animate-star-pop" style={POP_DELAY}>
                  <PieceArt role={type} color={color} px={ICON_PX} className="size-full" />
                </span>
              ) : (
                <PieceArt role={type} color={color} px={ICON_PX} className="size-full" />
              )}
            </span>
          ))}
        </span>
      ))}
      {plus}
    </span>
  );
}

/** A player card's second line with the tray after the words: the words give way first. Without a tray, just the words. */
export function TrayLine({ tray, children }: { tray?: TrayView; children?: ReactNode }) {
  if (!tray) return children;
  return (
    <span className="flex min-w-0 items-center gap-2">
      {children && <span className="min-w-0 truncate">{children}</span>}
      <CapturedTray tray={tray} />
    </span>
  );
}
