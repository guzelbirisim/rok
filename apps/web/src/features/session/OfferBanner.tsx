import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { HandshakeIcon, HourglassIcon, type LucideIcon, MessageCircleIcon, RotateCcwIcon, Undo2Icon, XIcon } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { playSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import type { OfferKind } from '../modes/types';
import { type ShownOffer, visibleOffers } from './offers';

/** How long a notice (a gift of time, a partner's call) stays over the board. */
const NOTICE_MS = 4_000;
/** The board's edge glows this long when something new arrives. */
const GLOW_MS = 1_400;

const ICONS: Record<OfferKind, LucideIcon> = {
  draw: HandshakeIcon,
  undo: Undo2Icon,
  rematch: RotateCcwIcon,
  time: HourglassIcon,
  team: MessageCircleIcon,
};

/** The picture-in-picture badge's words: a glance, not a sentence. */
const BADGES: Record<OfferKind, MessageDescriptor> = {
  draw: msg`Draw?`,
  undo: msg`Undo?`,
  rematch: msg`Rematch?`,
  time: msg`+30 s`,
  team: msg`Partner`,
};

/** Two quick rising notes: unlike a move, a capture or a plain notification, so an offer is heard even without looking. */
function playOfferChime(): void {
  playSound('notify', { rate: 1.15 });
  window.setTimeout(() => playSound('notify', { rate: 1.5 }), 130);
}

export interface OfferAlerts {
  /** What shows over the board now, newest last. */
  shown: ShownOffer[];
  /** The board's edge glows: something just arrived. */
  glow: boolean;
  dismiss: (key: string) => void;
}

/**
 * Turns the offers for this viewer into what the screen shows: a chime and a glow once per new offer,
 * notices that fade by themselves, and offers the viewer waved off. Notices already there when the
 * screen opens are old news; offers waiting for an answer always alert.
 */
export function useOfferAlerts(offers: ShownOffer[]): OfferAlerts {
  const known = useRef<Set<string> | null>(null);
  const latest = useRef(offers);
  latest.current = offers;
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [glowing, setGlowing] = useState(0);
  const keys = offers.map((o) => o.key).join('\n');

  useEffect(() => {
    const isNotice = (o: ShownOffer) => !o.accept && !o.decline;
    const current = latest.current.filter((o) => keys.split('\n').includes(o.key));
    if (known.current === null) known.current = new Set(current.filter(isNotice).map((o) => o.key));
    const seen = known.current;
    const arrived = current.filter((o) => !seen.has(o.key));
    if (arrived.length === 0) return;
    for (const o of arrived) seen.add(o.key);
    playOfferChime();
    setGlowing((n) => n + 1);
    const notices = arrived.filter(isNotice).map((o) => o.key);
    if (notices.length > 0) setFresh((before) => new Set([...before, ...notices]));
  }, [keys]);

  useEffect(() => {
    if (fresh.size === 0) return;
    const timer = window.setTimeout(() => setFresh(new Set()), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [fresh]);

  const [glow, setGlow] = useState(false);
  useEffect(() => {
    if (glowing === 0) return;
    setGlow(true);
    const timer = window.setTimeout(() => setGlow(false), GLOW_MS);
    return () => window.clearTimeout(timer);
  }, [glowing]);

  return {
    shown: visibleOffers(offers, fresh, dismissed),
    glow,
    dismiss: (key) => setDismissed((before) => new Set([...before, key])),
  };
}

/** Over the board: the newest offer as a banner across its top edge, and the edge glow when one arrives. */
export function OfferLayer({ alerts }: { alerts: OfferAlerts }) {
  const offer = alerts.shown.at(-1);
  const reduced = useReducedMotion();
  // With reduced motion the banner only fades; otherwise it also drops in from above and lifts away.
  const hidden = reduced ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.97 };
  return (
    <>
      {/* Always there, so it can fade out (glow over, offer answered or withdrawn) instead of vanishing. */}
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute -inset-1 z-20 rounded-2xl shadow-[0_0_0_4px_var(--star),0_0_32px_8px_color-mix(in_oklab,var(--star)_70%,transparent)] transition-opacity ease-out',
          alerts.glow && offer ? 'opacity-100 duration-200' : 'opacity-0 duration-700',
        )}
      />
      {/* Across the board's top edge, half over the opponent's clock bar but short of its clock (which sits at the
          bar's right end): the far rank and the time stay in sight while it waits. A narrow board has no room
          beside the clock, so there it drops onto the board's top rows instead. */}
      <div className="@container pointer-events-none absolute inset-x-2 top-0 z-30">
        <div className="flex -translate-y-[60%] justify-start @max-[24rem]:translate-y-1 @max-[24rem]:justify-center">
          <AnimatePresence mode="wait" initial={false}>
            {offer && (
              <motion.div
                key={offer.key}
                className="flex w-full justify-[inherit]"
                initial={hidden}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ ...hidden, transition: { duration: 0.25, ease: 'easeIn' } }}
                transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <OfferCard offer={offer} more={alerts.shown.length - 1} onDismiss={() => alerts.dismiss(offer.key)} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </>
  );
}

function OfferCard({ offer, more, onDismiss }: { offer: ShownOffer; more: number; onDismiss: () => void }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const Icon = ICONS[offer.kind];
  const answer = (act: () => unknown) => {
    setBusy(true);
    void Promise.resolve(act()).finally(() => setBusy(false));
  };
  const notice = !offer.accept && !offer.decline;
  return (
    <div
      role="alert"
      className="pointer-events-auto flex w-full max-w-md min-w-[min(18rem,calc(100vw-2rem))] flex-wrap items-center gap-2 rounded-[14px] border-3 border-ink bg-star py-1.5 pr-1.5 pl-2 text-ink shadow-[0_4px_0_var(--ink)] @min-[24rem]:max-w-[min(28rem,calc(100%-7rem))]"
    >
      <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-ink text-star">
        <span aria-hidden className="absolute inset-0 rounded-full bg-ink/50 motion-safe:animate-ping" />
        <Icon className="relative size-5" aria-hidden />
      </span>
      <span
        className={cn(
          'arcade-label line-clamp-2 min-w-0 flex-1 text-sm leading-tight max-[400px]:text-xs',
          // A narrow board has no room for the question and both answers in one row: the answers go below it.
          offer.accept && '@max-[24rem]:basis-[calc(100%-2.75rem)]',
        )}
      >
        {offer.text}
        {more > 0 && <span className="ml-1.5 text-xs opacity-70">+{more}</span>}
      </span>
      {offer.accept && (
        <Button size="sm" className="max-[400px]:px-2.5 @max-[24rem]:ml-auto" disabled={busy} onClick={() => answer(offer.accept!)}>
          <Trans>Yes</Trans>
        </Button>
      )}
      {offer.decline && (
        <Button size="sm" variant="secondary" className="max-[400px]:px-2.5" disabled={busy} onClick={() => answer(offer.decline!)}>
          {offer.kind === 'rematch' ? <Trans>Not now</Trans> : <Trans>No</Trans>}
        </Button>
      )}
      {notice && (
        <Button size="icon-sm" variant="quiet" className="shrink-0 text-ink" aria-label={t`Hide`} onClick={onDismiss}>
          <XIcon />
        </Button>
      )}
    </div>
  );
}

/** Picture-in-picture: a small pulsing badge over the board's corner, so an offer is seen even in the tiny window. */
export function OfferBadge({ alerts }: { alerts: OfferAlerts }) {
  const { t } = useLingui();
  const offer = alerts.shown.at(-1);
  if (!offer) return null;
  const Icon = ICONS[offer.kind];
  return (
    <span
      role="status"
      aria-label={offer.text}
      className="arcade-label pointer-events-none absolute top-2 left-2 z-30 flex items-center gap-1 rounded-full border-2 border-ink bg-star px-2 py-0.5 text-xs text-ink shadow-[0_2px_0_var(--ink)] motion-safe:animate-pulse"
    >
      <Icon className="size-3.5" aria-hidden />
      {t(BADGES[offer.kind])}
    </span>
  );
}
