import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { CircleHelp, Lightbulb, XIcon } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { track } from '@/lib/telemetry';
import { slugId } from '@/lib/telemetry/ids';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/ui/drawer';
import type { TermId } from './glossary';
import { Illustration } from './Illustration';
import { Term } from './InfoHint';
import { useTipTurn } from './tipQueue';
import { useFirstTime } from './useFirstTime';

export interface HelpStep {
  /** Picture for the step (a bundled illustration). */
  illustration?: IllustrationName;
  /** Custom picture instead of an illustration, e.g. a colored lucide badge. Not for mode metadata (keep that serializable). */
  icon?: ReactNode;
  title: MessageDescriptor;
  /** Plain text, one or two short sentences. */
  text: MessageDescriptor;
  /** Glossary words shown as tappable chips under the step. */
  terms?: TermId[];
}

/** A help sheet's words are `msg` descriptors: mode metadata and other data define them outside components. */
export interface HelpContent {
  title: MessageDescriptor;
  illustration?: IllustrationName;
  intro?: MessageDescriptor;
  steps: readonly HelpStep[];
  tips?: readonly MessageDescriptor[];
}

export interface HelpSheetProps extends HelpContent {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Illustrated step-by-step help: a bottom sheet on phones, a dialog on wider screens. */
export function HelpSheet({ open, onOpenChange, ...content }: HelpSheetProps) {
  const wide = useMediaQuery('(min-width: 640px)');
  if (wide) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg gap-5">
          <HelpBody content={content} Title={DialogTitle} Description={DialogDescription} onDone={() => onOpenChange(false)} />
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          <HelpBody content={content} Title={DrawerTitle} Description={DrawerDescription} onDone={() => onOpenChange(false)} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function HelpBody({
  content: { title, illustration, intro, steps, tips },
  Title,
  Description,
  onDone,
}: {
  content: HelpContent;
  Title: typeof DialogTitle | typeof DrawerTitle;
  Description: typeof DialogDescription | typeof DrawerDescription;
  onDone: () => void;
}) {
  const { t, i18n } = useLingui();
  const name = i18n._(title);
  return (
    <>
      <div className="flex items-center gap-3">
        {illustration && <Illustration name={illustration} className="size-14" />}
        <div className="flex min-w-0 flex-col gap-0.5 text-left">
          <Title className="arcade-title text-2xl">{name}</Title>
          <Description className={cn('text-muted-foreground', !intro && 'sr-only')}>
            {intro ? i18n._(intro) : t`How ${name} works`}
          </Description>
        </div>
      </div>
      <ol className="flex flex-col gap-3">
        {steps.map((step, i) => (
          <li key={step.title.id} className="flex gap-3 rounded-[14px] border-3 border-ink bg-muted p-3">
            <span className="relative grid size-12 shrink-0 place-items-center">
              {step.icon ?? (step.illustration ? <Illustration name={step.illustration} className="size-11" /> : null)}
              <span className="absolute -top-1.5 -left-1.5 grid size-6 place-items-center rounded-md border-2 border-ink bg-accent text-xs font-black text-accent-foreground">
                {i + 1}
              </span>
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-lg leading-tight font-extrabold">{i18n._(step.title)}</p>
              <p className="text-sm leading-snug text-muted-foreground">{i18n._(step.text)}</p>
              {step.terms && step.terms.length > 0 && (
                <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold text-accent">
                  {step.terms.map((term) => (
                    <Term key={term} id={term} />
                  ))}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      {tips && tips.length > 0 && (
        <div className="flex flex-col gap-2 rounded-[14px] border-3 border-ink bg-star/10 p-3">
          <p className="arcade-label flex items-center gap-1.5 text-sm text-star">
            <Lightbulb className="size-4" aria-hidden /> <Trans>Tips</Trans>
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-snug">
            {tips.map((tip) => (
              <li key={tip.id}>{i18n._(tip)}</li>
            ))}
          </ul>
        </div>
      )}
      <Button onClick={onDone} className="self-stretch sm:self-end">
        <Trans>Got it!</Trans>
      </Button>
    </>
  );
}

export interface HowToPlayButtonProps extends HelpContent {
  /** Opens the sheet by itself the first time per key (e.g. 'mode:bughouse'), while beginner tips are on. */
  firstTimeKey?: string;
  /** Button text, e.g. "How it works" for things that aren't games. */
  label?: MessageDescriptor;
  size?: 'sm' | 'md';
  className?: string;
}

const HOW_TO_PLAY = msg`How to play`;

/** "How to play" pill that opens a HelpSheet. Hidden in picture-in-picture. */
export function HowToPlayButton({ firstTimeKey, label = HOW_TO_PLAY, size = 'sm', className, ...content }: HowToPlayButtonProps) {
  const { i18n } = useLingui();
  const [open, setOpen] = useState(false);
  const compact = useIsCompact();
  // Without a key there's nothing to remember; the empty key is never marked seen.
  const firstTime = useFirstTime(firstTimeKey ?? '');
  const autoOpen = firstTimeKey !== undefined && firstTime.first;
  const { done } = firstTime;

  useEffect(() => {
    if (!autoOpen) return;
    setOpen(true);
    done();
  }, [autoOpen, done]);

  if (compact) return null;
  return (
    <>
      <Button
        variant="secondary"
        size={size}
        className={className}
        onClick={() => {
          track('help_open', { kind: 'howTo', id: slugId(firstTimeKey ?? content.title.message ?? content.title.id) });
          setOpen(true);
        }}
      >
        <CircleHelp /> {i18n._(label)}
      </Button>
      <HelpSheet open={open} onOpenChange={setOpen} {...content} />
    </>
  );
}

export interface TipBannerProps {
  /** Remembered per id: once dismissed it doesn't come back (until Settings > Reset tips). */
  id: string;
  illustration?: IllustrationName;
  className?: string;
  children: ReactNode;
}

/** Memory key of a TipBanner; one place so `useTipVisible` and the banner always agree. */
const tipKey = (id: string) => `tip:${id}`;

/**
 * Whether `<TipBanner id={id}>` still wants to show (tips on, not dismissed, not in PiP). For layouts
 * that make room for the banner, e.g. a board that shrinks while it's there. Banners take turns
 * (`tipQueue`), so a second one may still be waiting for the first to be dismissed.
 */
export function useTipVisible(id: string): boolean {
  return useFirstTime(tipKey(id)).first;
}

/**
 * One-sentence tip for newcomers with a close button. Hidden when beginner tips are off and in picture-in-picture.
 * Only one shows at a time: others wait in line until it's dismissed.
 */
export function TipBanner({ id, illustration = 'sparkles', className, children }: TipBannerProps) {
  const { t } = useLingui();
  const { first, done } = useFirstTime(tipKey(id));
  const turn = useTipTurn(id, first);
  if (!turn) return null;
  return (
    <div
      role="note"
      className={cn(
        'fade-in-0 slide-in-from-top-2 flex animate-in items-center gap-3 rounded-[14px] border-3 border-ink bg-[color-mix(in_oklab,var(--accent)_14%,var(--card))] py-2 pr-2 pl-3 shadow-[0_4px_0_var(--ink)]',
        className,
      )}
    >
      <Illustration name={illustration} className="size-9" />
      <p className="min-w-0 flex-1 text-sm leading-snug font-semibold">{children}</p>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t`Got it, hide this tip`}
        onClick={() => {
          track('tip_dismiss', { id: slugId(id) });
          done();
        }}
        className="shrink-0"
      >
        <XIcon />
      </Button>
    </div>
  );
}
