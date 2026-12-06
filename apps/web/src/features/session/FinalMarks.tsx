import type { MessageDescriptor } from '@lingui/core';
import { Trans, useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import type { GameResult, SessionResult } from '@rok/shared';
import { EyeIcon } from 'lucide-react';
import { type CSSProperties, useContext, useMemo } from 'react';
import { squareXY } from '@/boards/boardMarks';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { FinalPauseContext } from './finalPause';
import { badgeText, finalMarks, isBoardReason, type MarkTone } from './finalPosition';

const GLOW: Record<Exclude<MarkTone, 'draw'>, CSSProperties> = {
  loss: {
    background: 'radial-gradient(circle, rgb(255 59 107 / 0.85) 0%, rgb(255 59 107 / 0.45) 45%, transparent 75%)',
    boxShadow: 'inset 0 0 0 3px rgb(255 59 107)',
  },
  win: {
    background: 'radial-gradient(circle, rgb(255 225 77 / 0.8) 0%, rgb(255 225 77 / 0.35) 45%, transparent 75%)',
    boxShadow: 'inset 0 0 0 3px rgb(255 225 77)',
  },
};

const CHIP_TINT = { loss: 'danger', win: 'star', draw: undefined } as const;

/** One result badge: red for a board win, an ink chip for draws and endings off the board. */
function EndBadge({ text, tone, big = false }: { text: MessageDescriptor; tone: MarkTone; big?: boolean }) {
  const { t } = useLingui();
  return (
    <Chip
      role="status"
      tint={CHIP_TINT[tone]}
      className={cn(
        // Sized from the board (the overlay is a size container), from PiP boards to big desktop ones.
        'animate-title-slam border-2 border-ink shadow-[0_3px_0_var(--ink)]',
        big ? 'px-3 text-[length:max(11px,min(5.5cqw,20px))]' : 'px-1.5 py-0.5 text-[length:max(9px,min(3.6cqw,14px))]',
        tone === 'draw' && 'text-foreground',
      )}
    >
      {t(text)}
    </Chip>
  );
}

/** Where a badge pinned to the square at (x, y) goes: just above it (below on the top row), kept inside the board. */
function badgeSpot(x: number, y: number): CSSProperties {
  const below = y === 0;
  return {
    ...(x === 0 ? { left: '0.5%' } : x === 7 ? { right: '0.5%' } : { left: `${(x + 0.5) * 12.5}%` }),
    top: `${(below ? 1 : y) * 12.5}%`,
    translate: `${x === 0 || x === 7 ? '0' : '-50%'} ${below ? '4px' : 'calc(-100% - 4px)'}`,
  };
}

/**
 * The result drawn over a finished 8x8 board (put it in Board8's `overlay`): the mated king glows red,
 * the winner's gold, and a small badge says how it ended. A badge with no king to sit on (a draw by
 * repetition) shows in the middle while the screen holds the final position, then gets out of the way.
 * `badge={false}` keeps just the glows, for thumbnail boards too small for any text.
 */
export function BoardEndMarks({
  fen,
  orientation,
  outcome,
  badge = true,
}: {
  fen: string;
  orientation: Side;
  outcome: { result: GameResult | null; termination: string } | null;
  badge?: boolean;
}) {
  const pausing = useContext(FinalPauseContext);
  const marks = useMemo(() => finalMarks(fen, outcome), [fen, outcome]);
  if (!marks) return null;
  const at = marks.badge.square ? squareXY(marks.badge.square, orientation) : null;
  return (
    <div className="@container pointer-events-none absolute inset-0 z-20">
      {marks.glows.map(({ square, tone }) => {
        const p = squareXY(square, orientation);
        if (!p || tone === 'draw') return null;
        return (
          <div
            key={square}
            className="absolute rounded-[4px]"
            style={{ left: `${p.x * 12.5}%`, top: `${p.y * 12.5}%`, width: '12.5%', height: '12.5%', ...GLOW[tone] }}
          />
        );
      })}
      {!badge ? null : at ? (
        <div className="absolute" style={badgeSpot(at.x, at.y)}>
          <EndBadge text={marks.badge.text} tone={marks.badge.tone} />
        </div>
      ) : (
        pausing && (
          <div className="absolute inset-0 grid place-items-center">
            <EndBadge text={marks.badge.text} tone={marks.badge.tone} big />
          </div>
        )
      )}
    </div>
  );
}

/**
 * For boards without 8x8 squares (4 Player Chess, Chaos): the result badge in the middle of the board
 * while the screen holds the final position. Put it in the board's overlay, or over the board in a
 * `relative` box.
 */
export function CenterEndBadge({ result }: { result: SessionResult | null }) {
  const pausing = useContext(FinalPauseContext);
  if (!pausing || !result || result.kind === 'aborted') return null;
  const tone: MarkTone = result.kind === 'win' && isBoardReason(result.reason) ? 'loss' : 'draw';
  return (
    <div className="@container pointer-events-none absolute inset-0 z-20 grid place-items-center">
      <EndBadge text={badgeText(result.reason)} tone={tone} big />
    </div>
  );
}

/**
 * Holds the place of the game's buttons while the final position shows (as tall as their row, so the
 * board doesn't jump) and lets anyone skip to the result. Any tap or key press skips too.
 */
export function ShowResultButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="flex h-14 w-full items-center justify-center pb-1">
      <Button size="sm" variant="secondary" onClick={onClick}>
        <EyeIcon /> <Trans>Show result</Trans>
      </Button>
    </div>
  );
}
