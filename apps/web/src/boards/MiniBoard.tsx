import { useLingui } from '@lingui/react/macro';
import { memo, type ReactNode, useState, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { clockLeft, formatClock } from '@/ui/kit/clock-format';
import { SideMark } from '@/ui/kit/PlayerChip';
import { DARK_SQUARES_PATH, kingCell, type MiniColor, piecesOf, squareCell } from './miniBoardGeometry';
import { BOARD_THEMES } from './themes';

// Bundled as separate asset files (URLs, never inlined); the browser decodes each once for every board.
const URLS = import.meta.glob<string>('../assets/pieces/chessnut/*.svg', { eager: true, query: '?no-inline', import: 'default' });

export interface MiniPlayer {
  name: string;
  /**
   * `ms`: time left as of `since` (device time), default when the reading reached this clock. Pass
   * `since` so a remounted mini (layout switch) doesn't count down from the start again.
   */
  clock?: { ms: number; running: boolean; since?: number } | null;
  /** Their turn: bold name and a dot. */
  active?: boolean;
  /** The viewer plays this side: only their running clock and turn dot are lime. */
  you?: boolean;
  /** The color they play: a small disc before the name, so spectators see who is White and who is Black. */
  color?: 'white' | 'black';
}

export interface MiniBoardProps {
  /** Only the piece placement is read. */
  fen: string;
  /** The color at the bottom. Default white. */
  orientation?: MiniColor;
  /** Tinted; `from` is null for a Bughouse drop. */
  lastMove?: { from: string | null; to: string } | null;
  /** That side's king glows red. */
  check?: MiniColor | null;
  /** Slim name and clock rows above and below the board. */
  top?: MiniPlayer;
  bottom?: MiniPlayer;
  /** Small pill over the board's corner, e.g. "1-0". */
  badge?: ReactNode;
  /** "Your turn" glow. */
  glow?: boolean;
  /** Ring for the board that is shown big. */
  selected?: boolean;
  /** Makes the whole mini a button. */
  onSelect?: () => void;
  /** Accessible name when `onSelect` is set. */
  label?: string;
  className?: string;
}

/**
 * A static board for watching many games at once: one SVG with the piece images, the last move tinted.
 * No chess library, drag and drop, sounds or size observers; its width comes from the parent.
 */
export function MiniBoard({ top, bottom, badge, glow, selected, onSelect, label, className, ...board }: MiniBoardProps) {
  const body = (
    <>
      {top && <MiniRow player={top} />}
      <div
        className={cn(
          'relative rounded-md border-2 border-ink',
          glow && 'shadow-[0_0_0_3px_var(--primary),0_0_14px_var(--primary)]',
          selected && 'shadow-[0_0_0_3px_var(--accent)]',
        )}
      >
        <BoardSvg {...board} />
        {badge && (
          <span className="absolute right-0.5 bottom-0.5 rounded-md border-2 border-ink bg-card px-1 text-[11px] leading-tight font-extrabold">
            {badge}
          </span>
        )}
      </div>
      {bottom && <MiniRow player={bottom} />}
    </>
  );
  const classes = cn('flex w-full min-w-0 flex-col gap-1', className);
  if (!onSelect) return <div className={classes}>{body}</div>;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onSelect}
      className={cn(classes, 'cursor-pointer rounded-lg text-left outline-none focus-visible:ring-4 focus-visible:ring-ring/60')}
    >
      {body}
    </button>
  );
}

const BoardSvg = memo(function BoardSvg({
  fen,
  orientation = 'white',
  lastMove = null,
  check = null,
}: Pick<MiniBoardProps, 'fen' | 'orientation' | 'lastMove' | 'check'>) {
  const { t } = useLingui();
  const theme = BOARD_THEMES[useSettings((s) => s.boardTheme)];
  const pieces = piecesOf(fen, orientation);
  const moved = [squareCell(lastMove?.from, orientation), squareCell(lastMove?.to, orientation)];
  const king = check ? kingCell(pieces, check) : null;
  return (
    <svg viewBox="0 0 8 8" className="block aspect-square w-full rounded-[4px]" role="img" aria-label={t`Board`}>
      <rect width="8" height="8" fill={theme.light} />
      <path d={DARK_SQUARES_PATH} fill={theme.dark} />
      {moved.map((c) => c && <rect key={`${c.row}${c.col}`} x={c.col} y={c.row} width="1" height="1" fill={theme.highlight} />)}
      {king && <circle cx={king.col + 0.5} cy={king.row + 0.5} r="0.55" fill="rgb(255 70 90 / 0.8)" />}
      {pieces.map((p) => (
        <image key={`${p.row}${p.col}`} href={URLS[`../assets/pieces/chessnut/${p.key}.svg`]} x={p.col} y={p.row} width="1" height="1" />
      ))}
    </svg>
  );
});

function MiniRow({ player }: { player: MiniPlayer }) {
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs leading-tight">
      <span
        aria-hidden
        className={cn('size-1.5 shrink-0 rounded-full', player.active ? (player.you ? 'bg-primary' : 'bg-white') : 'bg-transparent')}
      />
      {player.color && <SideMark color={player.color} size="xs" className="size-3 rounded-[3px] border" />}
      <span className={cn('min-w-0 flex-1 truncate', player.active ? 'font-extrabold' : 'font-semibold text-muted-foreground')}>
        {player.name}
      </span>
      {player.clock && <MiniClock ms={player.clock.ms} running={player.clock.running} since={player.clock.since} yours={!!player.you} />}
    </span>
  );
}

function MiniClock({ ms, running, since, yours }: { ms: number; running: boolean; since?: number; yours: boolean }) {
  // Restart the local countdown from every new reading.
  const [anchor, setAnchor] = useState(() => ({ ms, running, since, at: since ?? Date.now() }));
  if (anchor.ms !== ms || anchor.running !== running || anchor.since !== since) setAnchor({ ms, running, since, at: since ?? Date.now() });
  const now = useTicker(running);
  const left = clockLeft(ms, running, anchor.at, now);
  return (
    <span
      role="timer"
      aria-live="off"
      className={cn(
        'shrink-0 rounded-[5px] px-1 font-extrabold tabular-nums',
        // Lime only ever means the viewer's own turn; anyone else's running clock is white.
        running ? (yours ? 'bg-primary text-primary-foreground' : 'bg-white text-ink') : 'bg-ink text-white',
        left < 20_000 && (running ? 'bg-destructive text-ink' : 'text-destructive'),
      )}
    >
      {formatClock(left)}
    </span>
  );
}

// One shared interval for every running mini clock, instead of one timer per clock.
const TICK_MS = 200;
const listeners = new Set<() => void>();
let tickTimer: number | null = null;
let tickNow = Date.now();

function subscribeTick(listener: () => void): () => void {
  listeners.add(listener);
  if (!tickTimer) {
    tickNow = Date.now();
    tickTimer = window.setInterval(() => {
      tickNow = Date.now();
      for (const l of listeners) l();
    }, TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && tickTimer) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
  };
}

const noSubscribe = () => () => {};

/** The shared tick's time while `on`; otherwise doesn't re-render. */
function useTicker(on: boolean): number {
  return useSyncExternalStore(
    on ? subscribeTick : noSubscribe,
    () => tickNow,
    () => tickNow,
  );
}
