import type { I18n } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import type { DropRole, Pocket as PocketCounts } from '@rok/shared';
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { moveHint } from './boardDrawing';
import { followPointer } from './followPointer';
import { usePieces } from './pieces';
import { BOARD_THEMES } from './themes';

export const POCKET_ROLES: readonly DropRole[] = ['p', 'n', 'b', 'r', 'q'];

/** "2 pawns": how many of one piece type there are, for screen readers. */
export function pieceCount(i18n: I18n, role: DropRole, count: number): string {
  switch (role) {
    case 'p':
      return i18n._(msg`${plural(count, { one: '# pawn', other: '# pawns' })}`);
    case 'n':
      return i18n._(msg`${plural(count, { one: '# knight', other: '# knights' })}`);
    case 'b':
      return i18n._(msg`${plural(count, { one: '# bishop', other: '# bishops' })}`);
    case 'r':
      return i18n._(msg`${plural(count, { one: '# rook', other: '# rooks' })}`);
    case 'q':
      return i18n._(msg`${plural(count, { one: '# queen', other: '# queens' })}`);
  }
}

/** A piece in the chosen set. `px` is its drawn size: under 30px it uses the classic set, which reads better small. */
export function PieceArt({ role, color, px, className }: { role: DropRole; color: Side; px?: number; className?: string }) {
  const pieces = usePieces(px);
  return (
    <span className={cn('block [&>*]:size-full', className)}>{pieces[`${color === 'white' ? 'w' : 'b'}${role.toUpperCase()}`]?.()}</span>
  );
}

/** Drag must travel this far (px) before a press on a pocket piece counts as a drag, not a tap. */
const DRAG_SLOP = 6;

interface Drag {
  role: DropRole;
  x: number;
  y: number;
}

export interface DropControl {
  /** The pocket piece picked by a tap, or being dragged. */
  selected: DropRole | null;
  drag: Drag | null;
  pick: (role: DropRole, event: ReactPointerEvent) => void;
  /** Keyboard and plain clicks: toggles the selection. */
  toggle: (role: DropRole) => void;
  dropOn: (square: string) => void;
  cancel: () => void;
}

/**
 * Picking pocket pieces: tap a piece then a square, or drag it onto the board. The square under
 * the pointer is found through the DropLayer's `data-drop-square` cells.
 */
export function useDropControl(
  legalDrops: Record<DropRole, string[]>,
  enabled: boolean,
  onDrop: (role: DropRole, square: string) => void,
): DropControl {
  const [picked, setPicked] = useState<DropRole | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const selected = enabled ? picked : null;
  // Pointer handlers outlive renders; they read the latest moves and callback from here.
  const latest = useRef({ legalDrops, onDrop });
  latest.current = { legalDrops, onDrop };
  /** Detaches the gesture in progress, if any. */
  const stopGesture = useRef<(() => void) | null>(null);
  useEffect(() => () => stopGesture.current?.(), []);

  function dropOn(square: string) {
    if (!selected) return;
    setPicked(null);
    if (latest.current.legalDrops[selected].includes(square)) latest.current.onDrop(selected, square);
  }

  function pick(role: DropRole, event: ReactPointerEvent) {
    // One gesture at a time: a second finger on the pocket is ignored.
    if (!enabled || event.button !== 0 || legalDrops[role].length === 0 || stopGesture.current) return;
    event.preventDefault();
    const wasPicked = picked === role;
    const start = { x: event.clientX, y: event.clientY };
    let moved = false;
    setPicked(role);

    const done = () => {
      stopGesture.current = null;
      setDrag(null);
    };
    const stop = followPointer(window, event.pointerId, {
      move(e) {
        if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_SLOP) return;
        moved = true;
        setDrag({ role, x: e.clientX, y: e.clientY });
      },
      end(e) {
        done();
        if (!moved) {
          // A tap: the second tap on the same piece puts it back.
          if (wasPicked) setPicked(null);
          return;
        }
        setPicked(null);
        const square = document
          .elementsFromPoint(e.clientX, e.clientY)
          .map((el) => (el instanceof HTMLElement ? el.dataset.dropSquare : undefined))
          .find((s) => s !== undefined);
        if (square && latest.current.legalDrops[role].includes(square)) latest.current.onDrop(role, square);
      },
      cancel() {
        done();
        setPicked(null);
      },
    });
    stopGesture.current = () => {
      stop();
      done();
    };
  }

  return {
    selected,
    drag: enabled ? drag : null,
    pick,
    toggle: (role) => enabled && legalDrops[role].length > 0 && setPicked((p) => (p === role ? null : role)),
    dropOn,
    cancel: () => setPicked(null),
  };
}

export interface PocketProps {
  pocket: PocketCounts;
  color: Side;
  /** Null: just showing what they hold. */
  control?: DropControl | null;
  /** Pieces that can be dropped now (count > 0 and some legal square). */
  droppable?: Record<DropRole, string[]>;
  size?: 'sm' | 'md';
  className?: string;
}

const SLOT = { sm: 'size-7', md: 'size-9' };
/** Piece size inside a slot (slot minus its border and padding). */
const SLOT_PIECE_PX = { sm: 20, md: 28 };

/** A player's pocket: one slot per piece type with its count. Tap or drag a piece to drop it. */
export function Pocket({ pocket, color, control, droppable, size = 'md', className }: PocketProps) {
  const { t, i18n } = useLingui();
  return (
    <div
      role="toolbar"
      aria-label={color === 'white' ? t`White pocket` : t`Black pocket`}
      className={cn('flex items-center gap-2 pt-1.5 pr-1.5', className)}
    >
      {POCKET_ROLES.map((role) => {
        const count = pocket[role];
        const usable = !!control && (droppable?.[role].length ?? 0) > 0;
        const selected = control?.selected === role;
        return (
          <button
            key={role}
            type="button"
            disabled={!usable}
            aria-pressed={usable ? selected : undefined}
            aria-label={pieceCount(i18n, role, count)}
            onPointerDown={usable ? (e) => control.pick(role, e) : undefined}
            onClick={usable ? (e) => e.detail === 0 && control.toggle(role) : undefined}
            className={cn(
              'relative shrink-0 touch-none rounded-[10px] border-2 border-ink bg-card p-0.5 shadow-[0_3px_0_var(--ink)] outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60',
              SLOT[size],
              count === 0 && 'opacity-30 shadow-none grayscale',
              usable && 'cursor-grab bg-surface-2 hover:-translate-y-0.5',
              selected && '-translate-y-1 border-primary bg-primary/30 shadow-[0_3px_0_var(--primary-edge)]',
            )}
          >
            <PieceArt role={role} color={color} px={SLOT_PIECE_PX[size]} className="size-full" />
            {count > 0 && (
              <span className="absolute -top-2 -right-2 grid size-4.5 place-items-center rounded-full border-2 border-ink bg-primary text-[10px] leading-none font-extrabold text-ink">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Sits over a Board8 (place it in the same relative box) while a pocket piece is picked: shows
 * where it may land and takes the tap or the drag release.
 */
export function DropLayer({ control, squares, orientation }: { control: DropControl; squares: string[]; orientation: Side }) {
  const { t } = useLingui();
  const theme = useSettings((s) => s.boardTheme);
  if (!control.selected) return null;
  // Same dot as Board8's move targets, so drops read like moves.
  const dot = moveHint(BOARD_THEMES[theme].moveDot);
  const files = orientation === 'white' ? 'abcdefgh' : 'hgfedcba';
  const ranks = orientation === 'white' ? '87654321' : '12345678';
  return (
    <div className="absolute inset-0 z-10 grid grid-cols-8 grid-rows-8">
      {[...ranks].flatMap((rank) =>
        [...files].map((file) => {
          const square = `${file}${rank}`;
          const legal = squares.includes(square);
          return (
            <button
              key={square}
              type="button"
              tabIndex={legal ? 0 : -1}
              data-drop-square={square}
              aria-label={legal ? t`Drop on ${square}` : undefined}
              aria-hidden={legal ? undefined : true}
              onClick={() => (legal ? control.dropOn(square) : control.cancel())}
              style={legal ? dot : undefined}
              className={cn('outline-none', legal && 'hover:bg-white/25 focus-visible:bg-white/30')}
            />
          );
        }),
      )}
    </div>
  );
}

/** The piece following the pointer while dragging from a pocket. */
export function DragGhost({ drag, color }: { drag: Drag | null; color: Side }) {
  if (!drag) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed z-50 size-14 -translate-x-1/2 -translate-y-1/2 drop-shadow-lg"
      style={{ left: drag.x, top: drag.y }}
    >
      <PieceArt role={drag.role} color={color} className="size-full" />
    </div>,
    document.body,
  );
}
