import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode, useRef, useState } from 'react';
import { type Label, labelText, renderText, sourceText, type Text } from '@/lib/i18n/text';
import { track } from '@/lib/telemetry';
import { slugId } from '@/lib/telemetry/ids';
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
  help,
  renderTrigger,
}: {
  side?: Side;
  content: ReactNode;
  /** Telemetry: which hint a tap or keyboard focus opened (hovering doesn't count). */
  help: { kind: 'infoHint' | 'term'; id: string };
  renderTrigger: (handlers: TriggerHandlers) => ReactNode;
}) {
  const [opened, setOpened] = useState<OpenedBy>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const pin = () => {
    if (opened !== 'pin') track('help_open', help);
  };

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
      pin();
      setOpened((o) => (o === 'pin' ? null : 'pin'));
    },
    onFocus: (e) => {
      if (!e.currentTarget.matches(':focus-visible')) return;
      pin();
      setOpened('pin');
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

function HintBody({ title, children }: { title?: Text; children: ReactNode }) {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-col gap-1">
      {title && <p className="text-base font-extrabold">{renderText(i18n, title)}</p>}
      <div className="leading-snug text-muted-foreground">{children}</div>
    </div>
  );
}

export interface InfoHintProps {
  /** Bold first line of the popover: a `msg` descriptor (keeps telemetry ids the same in every language) or translated text. */
  title?: Text;
  /** Accessible name of the "?" button. */
  label?: Label;
  side?: Side;
  className?: string;
  children: ReactNode;
}

const WHATS_THIS = msg`What's this?`;

/** Small round "?" that explains the thing next to it. Hidden in picture-in-picture. */
export function InfoHint({ title, label = WHATS_THIS, side, className, children }: InfoHintProps) {
  const { i18n } = useLingui();
  if (useIsCompact()) return null;
  return (
    <HintPopover
      side={side}
      help={{ kind: 'infoHint', id: slugId(sourceText(title) ?? sourceText(label) ?? 'info') }}
      content={<HintBody title={title}>{children}</HintBody>}
      renderTrigger={(handlers) => (
        <button
          type="button"
          aria-label={labelText(i18n, label)}
          {...handlers}
          className={cn(
            'inline-grid size-5 shrink-0 place-items-center rounded-full border-2 border-ink bg-surface-3 align-middle text-xs font-black text-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-4 focus-visible:ring-ring/60 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground',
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
  const { i18n } = useLingui();
  const entry = GLOSSARY[id];
  const compact = useIsCompact();
  const title = i18n._(entry.title);
  // German capitalizes its nouns, so its terms keep the catalog's case.
  const text = children ?? (i18n.locale === 'de' ? title : title.toLocaleLowerCase(i18n.locale));
  if (compact) return <span className={className}>{text}</span>;
  return (
    <HintPopover
      content={<HintBody title={entry.title}>{i18n._(entry.text)}</HintBody>}
      help={{ kind: 'term', id }}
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
