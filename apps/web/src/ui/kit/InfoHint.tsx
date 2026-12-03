import { type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover';
import { GLOSSARY, type TermId } from './glossary';

type Side = 'top' | 'right' | 'bottom' | 'left';

/** How a hint opened: hovering opens it loosely; a tap, click or keyboard focus pins it until dismissed. */
type OpenedBy = 'hover' | 'pin' | null;

/**
 * Popover that opens on tap, click, keyboard focus or mouse hover (hover alone never works on phones,
 * so the tap path is the main one). The trigger is rendered by the caller via `renderTrigger`.
 */
function HintPopover({
  side = 'top',
  content,
  renderTrigger,
}: {
  side?: Side;
  content: ReactNode;
  renderTrigger: (handlers: TriggerHandlers) => ReactNode;
}) {
  const [opened, setOpened] = useState<OpenedBy>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const closeSoon = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpened((o) => (o === 'hover' ? null : o)), 150);
  };
  const isMouse = (e: PointerEvent) => e.pointerType === 'mouse';

  const handlers: TriggerHandlers = {
    onPointerEnter: (e) => {
      if (!isMouse(e)) return;
      cancelClose();
      setOpened((o) => o ?? 'hover');
    },
    onPointerLeave: (e) => {
      if (isMouse(e)) closeSoon();
    },
    // Radix would toggle on click; a hover-opened hint should stay open when clicked instead.
    onClick: (e) => {
      e.preventDefault();
      e.stopPropagation();
      setOpened((o) => (o === 'pin' ? null : 'pin'));
    },
    onFocus: (e) => {
      if (e.currentTarget.matches(':focus-visible')) setOpened('pin');
    },
  };

  return (
    <Popover open={opened !== null} onOpenChange={(open) => !open && setOpened(null)}>
      <PopoverTrigger asChild>{renderTrigger(handlers)}</PopoverTrigger>
      <PopoverContent
        side={side}
        onPointerEnter={cancelClose}
        onPointerLeave={(e) => {
          if (isMouse(e)) closeSoon();
        }}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {content}
      </PopoverContent>
    </Popover>
  );
}

interface TriggerHandlers {
  onPointerEnter: (e: PointerEvent<HTMLButtonElement>) => void;
  onPointerLeave: (e: PointerEvent<HTMLButtonElement>) => void;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  onFocus: (e: FocusEvent<HTMLButtonElement>) => void;
}

function HintBody({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      {title && <p className="font-display text-base font-semibold">{title}</p>}
      <div className="leading-snug text-muted-foreground">{children}</div>
    </div>
  );
}

export interface InfoHintProps {
  /** Bold first line of the popover. */
  title?: string;
  /** Accessible name of the "?" button. */
  label?: string;
  side?: Side;
  className?: string;
  children: ReactNode;
}

/** Small round "?" that explains the thing next to it. Hidden in picture-in-picture. */
export function InfoHint({ title, label = "What's this?", side, className, children }: InfoHintProps) {
  if (useIsCompact()) return null;
  return (
    <HintPopover
      side={side}
      content={<HintBody title={title}>{children}</HintBody>}
      renderTrigger={(handlers) => (
        <button
          type="button"
          aria-label={label}
          {...handlers}
          className={cn(
            'inline-grid size-5 shrink-0 place-items-center rounded-full bg-surface-3 align-middle font-display text-xs font-bold text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-4 focus-visible:ring-ring/60 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground',
            className,
          )}
        >
          ?
        </button>
      )}
    />
  );
}

/** A chess word with a dotted underline; tap or hover shows its glossary definition. */
export function Term({ id, children, className }: { id: TermId; children?: ReactNode; className?: string }) {
  const entry = GLOSSARY[id];
  const compact = useIsCompact();
  const text = children ?? entry.title.toLowerCase();
  if (compact) return <span className={className}>{text}</span>;
  return (
    <HintPopover
      content={<HintBody title={entry.title}>{entry.text}</HintBody>}
      renderTrigger={(handlers) => (
        <button
          type="button"
          {...handlers}
          className={cn(
            'inline cursor-help rounded-sm font-[inherit] underline decoration-current/50 decoration-dotted decoration-2 underline-offset-[3px] outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring',
            className,
          )}
        >
          {text}
        </button>
      )}
    />
  );
}
