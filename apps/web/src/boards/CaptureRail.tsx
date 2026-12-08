import { useLingui } from '@lingui/react/macro';
import { TRAY_ORDER, type TrayPiece } from '@rok/rules';
import { type CSSProperties, useLayoutEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { type TrayView, trayLabel } from './captureTrays';
import { railSpacing } from './frameLayout';
import { PieceArt } from './Pocket';
import { FLIGHT_MS } from './pieceFlight';

type Direction = 'row' | 'row-reverse' | 'column' | 'column-reverse';

export interface CaptureRailProps {
  tray: TrayView;
  /** Along the board's left or right edge (a column) rather than above or below it (a row). */
  vertical: boolean;
  /** Fills from the far corner: the viewer's rail starts at the bottom or right, like pieces set down by their own hand. */
  fromEnd: boolean;
  /** Piece size in px (`railPiece`). */
  piece: number;
  /** Room around each piece across the rail, for its tilt and shadow (`RailFit.pad`): the rail is `piece + pad` thick. */
  pad: number;
  /** The rail's length in px, usually the board's edge. */
  length: number;
  className?: string;
  style?: CSSProperties;
}

/** Tilts and nudges across the rail, so the pieces look set down by hand rather than lined up. Fixed per slot: they never jitter. */
const TILTS = [-7, 5, -3, 8, -5, 3, -8, 6, -2];
const NUDGES = [0, -1.5, 1, -1, 1.5, 0, -0.5, 1, -1.5];
const SHADOW = 'drop-shadow(0 2px 1.5px rgb(0 0 0 / 0.55))';
/** Black pieces get a thin light rim so they read on the dark rail. */
const RIM = 'drop-shadow(0 0 1px rgb(255 255 255 / 0.95)) drop-shadow(0 0 1px rgb(255 255 255 / 0.5))';
/** The edge of a slot farthest from where the rail starts: each piece sits there, overlapping the one before. */
const FAR_EDGE = { row: 'right', 'row-reverse': 'left', column: 'bottom', 'column-reverse': 'top' } as const;
/** The edge of a slot on the side where the rail starts: where the rail's first piece sits. */
const START_EDGE = { row: 'left', 'row-reverse': 'right', column: 'top', 'column-reverse': 'bottom' } as const;
/** The margin that separates the lead chip from the pieces before it. */
const LEAD_MARGIN = { row: 'marginLeft', 'row-reverse': 'marginRight', column: 'marginTop', 'column-reverse': 'marginBottom' } as const;

/**
 * The pieces one player has taken, lying beside the board like on a real table: grouped from pawns to
 * queens, each kind overlapping a little with a slight tilt, and the material lead as a "+3" chip after them.
 * A piece that just flew in makes room smoothly and pops as it lands.
 */
export function CaptureRail({ tray, vertical, fromEnd, piece, pad, length, className, style }: CaptureRailProps) {
  const { i18n } = useLingui();
  const { id, color, counts, lead, pop, latest } = tray;
  const direction: Direction = vertical ? (fromEnd ? 'column-reverse' : 'column') : fromEnd ? 'row-reverse' : 'row';
  const kinds = TRAY_ORDER.filter((t) => counts[t] > 0);
  // The chip is about a piece long either way; a little more leaves room for two digits.
  const chip = lead > 0 ? Math.round(piece * 1.1) : 0;
  const { step, gap } = railSpacing(
    TRAY_ORDER.map((t) => counts[t]),
    length - pad,
    piece,
    chip,
    vertical,
  );
  const thickness = piece + pad;
  return (
    <div
      role="img"
      aria-label={trayLabel(i18n, counts, lead)}
      data-capture-tray={id}
      className={cn(
        'flex shrink-0 items-center rounded-[10px] transition-[background-color,box-shadow] duration-300',
        // An empty rail keeps its place (the board never resizes on the first capture) but shows no gutter yet.
        kinds.length > 0 || lead > 0 ? 'bg-white/8 shadow-[inset_0_2px_4px_rgb(0_0_0/0.45)]' : 'bg-transparent shadow-none',
        className,
      )}
      style={{
        ...style,
        flexDirection: direction,
        width: vertical ? thickness : length,
        height: vertical ? length : thickness,
        padding: pad / 2,
      }}
    >
      {kinds.map((type, k) => (
        <div key={type} data-tray-piece={type} className="flex shrink-0" style={{ flexDirection: direction }}>
          {Array.from({ length: counts[type] }, (_, i) => (
            <Slot
              // biome-ignore lint/suspicious/noArrayIndexKey: pieces of one kind are interchangeable; the newest is the last
              key={i}
              type={type}
              index={i}
              first={k === 0 && i === 0}
              color={color}
              piece={piece}
              direction={direction}
              size={i === 0 ? piece + (k > 0 ? gap : 0) : step}
              landing={pop === type && i === counts[type] - 1}
              newest={latest === type && i === counts[type] - 1}
            />
          ))}
        </div>
      ))}
      {lead > 0 && <LeadChip lead={lead} piece={piece} style={kinds.length > 0 ? { [LEAD_MARGIN[direction]]: gap } : undefined} />}
    </div>
  );
}

interface SlotProps {
  type: TrayPiece;
  index: number;
  /** The rail's first slot: nothing lies before it to overlap. */
  first: boolean;
  color: TrayView['color'];
  piece: number;
  direction: Direction;
  /** Room the slot takes along the rail; its piece is `piece` big and overlaps the slot before when that is smaller. */
  size: number;
  /** The piece flying in right now: its slot opens up during the flight and the piece pops as it lands. */
  landing: boolean;
  /** The game's most recent capture: a soft glow and a slightly bigger piece until the next capture. */
  newest: boolean;
}

function Slot({ type, index, first, color, piece, direction, size, landing, newest }: SlotProps) {
  const ref = useRef<HTMLDivElement>(null);
  const vertical = direction.startsWith('column');
  const along = vertical ? 'height' : 'width';
  // Only on mount: a slot opens once, when its piece arrives.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the opening plays once, for the slot's first size
  useLayoutEffect(() => {
    if (!landing) return;
    ref.current?.animate([{ [along]: '0px' }, { [along]: `${size}px` }], {
      duration: FLIGHT_MS * 0.8,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
  }, []);
  const turn = TRAY_ORDER.indexOf(type) * 3 + index;
  const tilt = TILTS[turn % TILTS.length] ?? 0;
  const nudge = NUDGES[turn % NUDGES.length] ?? 0;
  // The player's own piece set, as on the board: drawn 1.2x, rail pieces stay big enough for its lines.
  const art = <PieceArt role={type} color={color} className="size-full" />;
  return (
    <div ref={ref} className={cn('relative shrink-0', newest && 'z-10')} style={{ [along]: size, [vertical ? 'width' : 'height']: piece }}>
      {/* The flight aims at this unrotated box; `data-tilt` lets the flying piece settle at the same angle.
          A piece hangs over the slot before it, but the first slot has none: while it opens from 0 its piece
          would hang past the rail's start (off the board's side, making the page scroll), so it sits at its
          start edge instead, the same place once the slot is open. */}
      <span
        data-tray-icon
        data-tilt={tilt}
        className="absolute"
        style={{ [first ? START_EDGE[direction] : FAR_EDGE[direction]]: 0, [vertical ? 'left' : 'top']: 0, width: piece, height: piece }}
      >
        {newest && (
          <span
            aria-hidden
            className="absolute inset-0 animate-in rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--primary)_75%,transparent),transparent)] fade-in-0 duration-500 motion-safe:zoom-in-50"
            // Lights up as the flying piece lands, not while it's still in the air.
            style={landing ? { animationDelay: `${FLIGHT_MS}ms`, animationFillMode: 'backwards' } : undefined}
          />
        )}
        <span
          className="block size-full motion-safe:transition-transform motion-safe:duration-300"
          style={{
            // The piece art leaves a margin around the glyph; 1.2x fills the slot without making the rail thicker.
            transform: `rotate(${tilt}deg) translate${vertical ? 'X' : 'Y'}(${nudge}px) scale(${newest ? 1.35 : 1.2})`,
            filter: color === 'black' ? `${RIM} ${SHADOW}` : SHADOW,
          }}
        >
          {landing ? (
            <span className="block size-full animate-star-pop" style={{ animationDelay: `${FLIGHT_MS}ms` }}>
              {art}
            </span>
          ) : (
            art
          )}
        </span>
      </span>
    </div>
  );
}

/** The material lead as a bold "+3" chip: at the end of a rail, or alone in picture-in-picture. */
export function LeadChip({
  lead,
  piece = 20,
  className,
  style,
}: {
  lead: number;
  piece?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full border-2 border-ink bg-star px-1.5 font-extrabold leading-none text-ink tabular-nums shadow-[0_2px_0_var(--ink)]',
        className,
      )}
      style={{ ...style, height: Math.max(18, Math.round(piece * 0.85)), fontSize: Math.max(11, Math.round(piece * 0.48)) }}
    >
      +{lead}
    </span>
  );
}
