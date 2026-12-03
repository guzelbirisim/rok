import { XIcon } from 'lucide-react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

const PIECE_NAMES: Record<PromotionPiece, string> = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };

export interface PromotionDialogProps {
  /** Pieces to offer, in display order; null while closed. */
  choices: readonly PromotionPiece[] | null;
  /** The piece art in the mover's colors. */
  renderPiece: (piece: PromotionPiece) => ReactNode;
  onPick: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

/**
 * The "pick a piece" overlay every board uses. Place it directly inside the board's relatively positioned,
 * focusable (`tabIndex={-1}`) frame. Focus moves to the first piece when it opens and stays inside while open
 * (Tab cycles, arrows move between pieces). Escape, a tap on the backdrop or anywhere outside cancels. On every
 * close focus returns to where it was, or to the board frame when that element is gone (boards re-render their
 * pieces) or nothing had focus, unless the user already moved focus elsewhere.
 */
export function PromotionDialog({ choices, renderPiece, onPick, onCancel }: PromotionDialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef<FocusReturn | null>(null);
  const open = choices !== null;

  // On close, after the closing click (if any) has moved focus where it was going: only a focus that ended up
  // nowhere (body) or still in the fading panel is brought back.
  useEffect(() => {
    if (open) return;
    const saved = restore.current;
    restore.current = null;
    if (!saved) return;
    const timer = setTimeout(() => {
      const active = document.activeElement;
      if (active && active !== document.body && !panel.current?.contains(active)) return;
      for (const target of [saved.previous, saved.frame]) {
        if (!target?.isConnected) continue;
        target.focus({ preventScroll: true });
        if (document.activeElement === target) return;
      }
    });
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <AnimatePresence>
      {choices && (
        <PromotionPanel panel={panel} restore={restore} choices={choices} renderPiece={renderPiece} onPick={onPick} onCancel={onCancel} />
      )}
    </AnimatePresence>
  );
}

interface FocusReturn {
  previous: HTMLElement | null;
  frame: HTMLElement | null;
}

interface PanelProps extends PromotionDialogProps {
  choices: readonly PromotionPiece[];
  panel: RefObject<HTMLDivElement | null>;
  restore: RefObject<FocusReturn | null>;
}

function PromotionPanel({ choices, renderPiece, onPick, onCancel, panel, restore }: PanelProps) {
  const titleId = useId();
  const present = useIsPresent();

  useEffect(() => {
    const previous = document.activeElement;
    const frame = panel.current?.parentElement ?? null;
    // Anything inside the board (its pieces, this panel on a second effect run) is re-rendered or about to go,
    // so the board frame itself stands in for it. The first capture wins (dev runs effects twice).
    restore.current ??= {
      previous: previous instanceof HTMLElement && previous !== document.body && !frame?.contains(previous) ? previous : null,
      frame,
    };
    panel.current?.querySelector<HTMLButtonElement>('[data-piece]')?.focus();
  }, [panel, restore]);

  useEffect(() => {
    if (!present) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) onCancel();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [present, panel, onCancel]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
      return;
    }
    const buttons = [...(panel.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const pieces = buttons.filter((b) => b.dataset.piece);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    if (event.key === 'Tab') next = buttons[(at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length];
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const i = pieces.indexOf(document.activeElement as HTMLButtonElement);
      next = pieces[(Math.max(i, 0) + (event.key === 'ArrowRight' ? 1 : -1) + pieces.length) % pieces.length];
    }
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  return (
    <motion.div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className="absolute inset-0 z-20 grid place-items-center rounded-2xl bg-background/70 backdrop-blur-[3px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="flex w-[88%] max-w-md flex-col items-center gap-3">
        <span id={titleId} className="font-display text-xl font-semibold [text-shadow:0_2px_0_rgb(0_0_0/0.3)] sm:text-2xl">
          Pick a piece!
        </span>
        <div className="flex w-full justify-center gap-[4%]">
          {choices.map((piece, i) => (
            <motion.button
              key={piece}
              type="button"
              data-piece={piece}
              aria-label={PIECE_NAMES[piece]}
              onClick={() => onPick(piece)}
              className="press-3d arcade-edge aspect-square w-[22%] rounded-[22%] bg-[linear-gradient(160deg,#fff_0%,#e7e3ff_100%)] outline-none [--press-edge:#9c87f0] focus-visible:ring-4 focus-visible:ring-ring"
              initial={{ scale: 0.3, y: 20, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 18, delay: i * 0.04 }}
            >
              {/* Padding on the inner span: percentages resolve against the button, not the whole row. */}
              <span className="block size-full p-[12%] [&>*]:block [&>*]:size-full">{renderPiece(piece)}</span>
            </motion.button>
          ))}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1.5 font-display text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60"
        >
          <XIcon className="size-4" /> Cancel
        </button>
      </div>
    </motion.div>
  );
}
