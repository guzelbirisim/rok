import { useLingui } from '@lingui/react/macro';
import { FOUR_ARMIES, type MiniBoardState, type MiniSide, type WatchGame } from '@rok/shared';
import { ARMY_COLORS, ARMY_LABELS } from '@/boards/fourPlayerGeometry';
import { MiniBoard, type MiniPlayer } from '@/boards/MiniBoard';
import { MiniFourBoard } from '@/boards/MiniFourBoard';
import { cn } from '@/lib/utils';
import { modeInfo } from '../modes/registry';
import { clockAtReceipt } from '../session/clockMath';
import { bottomColor, resultBadge, sideName, unitsOf, yourTurnOn } from './watchGames';

export interface GameMiniProps {
  game: WatchGame;
  /** Board edge in pixels; Bughouse is two of them side by side. */
  size: number;
  meId: string;
  receivedAt: number;
  offset: number;
  /** Only the board(s), no name rows (the phone strip). */
  bare?: boolean;
  selected?: boolean;
  onSelect: (game: WatchGame) => void;
}

/** One game in Watch all or a rail: its board(s) with names and clocks; tap to open it. */
export function GameMini({ game, size, meId, receivedAt, offset, bare, selected, onSelect }: GameMiniProps) {
  const { t, i18n } = useLingui();
  const info = modeInfo(game.mode);
  const modeName = t(info.label);
  const names = new Intl.ListFormat(i18n.locale).format([...new Set(game.seats.flatMap((s) => (s.user ? [s.user.name] : [])))]);
  const label = names ? t`${modeName}: ${names}. Open it big` : t`${modeName}: open seats. Open it big`;
  const select = () => onSelect(game);
  const badge = resultBadge(game.result);

  const player = (side: MiniSide, board: MiniBoardState, color: 'white' | 'black'): MiniPlayer | undefined => {
    if (bare) return undefined;
    const reading = side.clock ? game.clocks?.[side.clock] : undefined;
    return {
      name: sideName(game, side, meId),
      // A disc in the side's piece color: watchers see who is White and who is Black at a glance.
      color,
      active: game.status === 'active' && board.turn === color,
      clock: reading && {
        ms: clockAtReceipt(reading.remainingMs, reading.running, receivedAt, game.serverNow, offset),
        running: reading.running,
        // Anchored at arrival, so a mini that remounts (focus, layout switch) keeps the same time.
        since: receivedAt,
      },
    };
  };

  if (game.four) {
    const four = game.four;
    return (
      <button
        type="button"
        aria-label={label}
        onClick={select}
        style={{ width: size }}
        className="flex min-w-0 cursor-pointer flex-col gap-1 rounded-lg text-left outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
      >
        <span className={cn('relative rounded-md border-2 border-ink bg-ink', selected && 'shadow-[0_0_0_3px_var(--accent)]')}>
          <MiniFourBoard four={four} />
          {badge && <Badge>{badge}</Badge>}
        </span>
        {!bare && (
          <span className="flex min-w-0 flex-wrap gap-x-1.5 text-[11px] leading-tight font-bold">
            {FOUR_ARMIES.map((army) => {
              const seat = game.seats.find((s) => s.id === army);
              return (
                <span
                  key={army}
                  className={cn('flex min-w-0 items-center gap-0.5', four.armies[army].status === 'out' && 'line-through opacity-60')}
                >
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: ARMY_COLORS[army] }} />
                  <span className={cn('max-w-16 truncate', four.turn === army && 'text-primary')}>
                    {seat?.user ? (seat.user.id === meId ? t`You` : seat.user.name) : ARMY_LABELS[army]}
                  </span>
                </span>
              );
            })}
          </span>
        )}
      </button>
    );
  }

  if (game.boards.length === 0) {
    // A mode with no board to draw yet: a card with the mode and its players.
    return (
      <button
        type="button"
        aria-label={label}
        onClick={select}
        style={{ width: size, minHeight: size }}
        className="arcade-edge flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg bg-card p-2 text-center"
      >
        <span className="arcade-label text-xs text-accent">{t(info.label)}</span>
        <span className="line-clamp-3 text-xs font-bold">{names}</span>
        {badge && <span className="text-xs font-extrabold">{badge}</span>}
      </button>
    );
  }

  const boards = game.boards.slice(0, unitsOf(game));
  return (
    <div className="flex min-w-0 gap-1.5" style={{ width: size * boards.length + 6 * (boards.length - 1) }}>
      {boards.map((board, i) => {
        const bottom = bottomColor(game, board, meId);
        const top = bottom === 'white' ? 'black' : 'white';
        return (
          <MiniBoard
            // Boards of one game never reorder.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={i}
            fen={board.fen}
            orientation={bottom}
            lastMove={board.lastMove}
            check={board.check ? board.turn : null}
            top={player(board.sides[top], board, top)}
            bottom={player(board.sides[bottom], board, bottom)}
            glow={yourTurnOn(game, board, meId)}
            selected={selected}
            badge={i === boards.length - 1 ? badge : null}
            onSelect={select}
            label={label}
            className="flex-1"
          />
        );
      })}
    </div>
  );
}

function Badge({ children }: { children: string }) {
  return (
    <span className="absolute right-0.5 bottom-0.5 rounded-md border-2 border-ink bg-card px-1 text-[11px] leading-tight font-extrabold">
      {children}
    </span>
  );
}
