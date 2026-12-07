import type { MessageDescriptor } from '@lingui/core';
import { Trans, useLingui } from '@lingui/react/macro';
import { COSMETICS, REACTION_EMOTES, type ReactionArt, STICKER_IDS, STICKERS, type StickerId, type StickerPackId } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Clock, Lock, SmileIcon, SmilePlusIcon } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { type ReactNode, type PointerEvent as ReactPointerEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ACHIEVEMENTS } from '@/features/profile/achievementCatalog';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover';
import { Switch } from '@/ui/switch';
import { Tip } from '@/ui/tooltip';
import { CHARACTER_PACKS, EMOTES, isCharacter, STICKER_LABELS, STICKER_PACK_NAMES } from './emotes';
import { ReactionPicture } from './ReactionPicture';
import { useReactions } from './ReactionsProvider';
import { recentKey, usableRecent, useRecentReactions } from './recent';
import { type StickerArt, useStickerArt } from './useStickerArt';

/** Sticker packs in registry order, each with its stickers and how it's unlocked. */
const PACKS = COSMETICS.flatMap((c) =>
  c.kind === 'stickers'
    ? [
        {
          id: c.id as StickerPackId,
          free: c.source.type === 'free',
          unlockBy: c.source.type === 'achievement' ? c.source.achievementId : null,
          stickers: STICKER_IDS.filter((s) => STICKERS[s] === c.id),
          characters: CHARACTER_PACKS[c.id as StickerPackId],
        },
      ]
    : [],
);
type Pack = (typeof PACKS)[number];
type SectionId = 'recent' | 'emojis' | StickerPackId;

/** A pointer that moved this far (px) from where it went down is dragging, not tapping. */
const DRAG_PX = 8;
/**
 * A finger has to rest this long (ms) on a pick before it drags: the picker scrolls, and a swipe that starts on
 * a pick has to scroll it. A mouse or pen drags at once.
 */
const HOLD_MS = 350;
/** While a jump scrolls the list, the section highlight stays on the one jumped to. */
const JUMP_MS = 700;

interface Drag {
  art: ReactionArt;
  x: number;
  y: number;
}

interface Press {
  art: ReactionArt;
  x: number;
  y: number;
  id: number;
  /** Ready to drag: a mouse or pen at once, a finger once it has held still for HOLD_MS. */
  armed: boolean;
  timer: number | null;
}

/**
 * The game header's reaction button: one scrolling panel with what you sent last, the emojis and every sticker
 * pack (locked ones greyed, with how to unlock them), a row of section icons that jumps between them, and the
 * switch that turns reactions on or off right there. Where the board can take a spot, a pick is dropped with a
 * tap on the spot ("Pick a spot first", on by default) or dragged straight onto it; otherwise it's thrown at once.
 */
export function ReactionButton() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const reactions = useReactions();
  const set = useSettings((s) => s.set);
  const recent = useRecentReactions((s) => s.recent);
  const still = useReducedMotion() ?? false;
  const switchId = useId();
  const aimId = useId();
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [active, setActive] = useState<SectionId | null>(null);
  const mine = useQuery({ ...trpc.cosmetics.mine.queryOptions(), enabled: open });
  const art = useStickerArt(open);
  const start = useRef<Press | null>(null);
  const dragged = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const sections = useRef(new Map<SectionId, HTMLElement>());
  const jumpUntil = useRef(0);

  // While a pointer that went down on a pick is held: past DRAG_PX it drags a copy; letting go drops it there.
  const placeAt = reactions?.placeAt;
  const send = reactions?.send;
  useEffect(() => {
    if (!placeAt || !send) return;
    const release = () => {
      const s = start.current;
      if (s?.timer) window.clearTimeout(s.timer);
      start.current = null;
    };
    const move = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.id) return;
      const far = Math.hypot(e.clientX - s.x, e.clientY - s.y) >= DRAG_PX;
      if (!s.armed) {
        // A finger that moves before it has held still is swiping: leave it to the scroll.
        if (far) release();
        return;
      }
      if (!dragged.current && !far) return;
      dragged.current = true;
      setDrag({ art: s.art, x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.id) return;
      release();
      setDrag(null);
      if (!dragged.current) {
        // A finger held still and let go without moving: no drop, and the click that follows sends nothing.
        if (s.armed && e.pointerType === 'touch') dragged.current = true;
        return;
      }
      setOpen(false);
      const place = placeAt(e.clientX, e.clientY);
      if (place) send(s.art, place);
    };
    const cancel = () => {
      release();
      dragged.current = false;
      setDrag(null);
    };
    // Once a finger has held still the pick is lifted, so its moves drag it instead of scrolling the page.
    const touchMove = (e: TouchEvent) => {
      if (start.current?.armed) e.preventDefault();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', touchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', touchMove);
      release();
    };
  }, [placeAt, send]);

  if (!reactions) return null;
  const { on, cooling, canPlace, aimFirst } = reactions;
  const owned = mine.data?.owned;
  const lockedPack = (p: Pack) => (owned ? !owned.includes(p.id) : !p.free);
  const lockedSticker = (sticker: StickerId) => {
    const p = PACKS.find((pack) => pack.id === STICKERS[sticker]);
    return !p || lockedPack(p);
  };
  const recentArt = usableRecent(recent, lockedSticker);

  const pick = (picked: ReactionArt) => {
    // A drag ends with a click on the pick too; the drop already sent it.
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (canPlace && aimFirst) {
      setOpen(false);
      reactions.aim(picked);
    } else reactions.send(picked);
  };
  const pressed = (picked: ReactionArt) => (e: ReactPointerEvent) => {
    if (!canPlace || (e.pointerType === 'mouse' && e.button !== 0)) return;
    dragged.current = false;
    const press: Press = { art: picked, x: e.clientX, y: e.clientY, id: e.pointerId, armed: e.pointerType !== 'touch', timer: null };
    if (!press.armed)
      press.timer = window.setTimeout(() => {
        if (start.current !== press) return;
        press.armed = true;
        press.timer = null;
        // Lift a copy under the finger right away, so it's clear the pick can be dragged now.
        setDrag({ art: picked, x: press.x, y: press.y });
      }, HOLD_MS);
    start.current = press;
  };

  const ids: SectionId[] = [...(recentArt.length > 0 ? (['recent'] as const) : []), 'emojis', ...PACKS.map((p) => p.id)];
  const current = active && ids.includes(active) ? active : ids[0];
  const keep = (id: SectionId) => (el: HTMLElement | null) => {
    if (el) sections.current.set(id, el);
    else sections.current.delete(id);
  };
  // The section in view is the last one whose top has scrolled past the top of the list (the last one at the bottom).
  const onScroll = () => {
    const el = list.current;
    if (!el || performance.now() < jumpUntil.current) return;
    let inView = ids[0];
    for (const id of ids) {
      const section = sections.current.get(id);
      if (section && section.offsetTop - 8 <= el.scrollTop) inView = id;
    }
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) inView = ids[ids.length - 1];
    setActive(inView ?? null);
  };
  const jump = (id: SectionId) => {
    const section = sections.current.get(id);
    if (!section || !list.current) return;
    setActive(id);
    jumpUntil.current = performance.now() + JUMP_MS;
    list.current.scrollTo({ top: section.offsetTop, behavior: still ? 'auto' : 'smooth' });
  };

  const stickerPick = (sticker: StickerId, locked: boolean) => (
    <Pick
      key={sticker}
      art={{ sticker }}
      label={STICKER_LABELS[sticker]}
      stickers={art}
      disabled={cooling || locked}
      locked={locked}
      onPick={pick}
      onPress={pressed}
      // Characters hold still here until hovered or focused (`rok-char-idle`), so the loops don't all buzz at once.
      className={cn('aspect-square w-full p-1', isCharacter(sticker) && 'rok-char-idle')}
    />
  );

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          // The list opens at the top again, so the highlight starts on the first section.
          if (next) setActive(null);
        }}
      >
        <Tip label={t`Reactions`}>
          <PopoverTrigger asChild>
            <Button variant="quiet" size="icon-sm" aria-label={t`Reactions`}>
              {on ? <SmilePlusIcon /> : <SmileIcon className="opacity-50" />}
            </Button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent
          className={cn(
            'flex max-h-(--radix-popover-content-available-height) w-[19.5rem] flex-col gap-2 p-2.5',
            drag && 'pointer-events-none opacity-0',
          )}
        >
          {on ? (
            <>
              <nav aria-label={t`Jump to`} className="flex shrink-0 gap-1 rounded-[14px] border-3 border-ink bg-muted p-1">
                {ids.map((id) => {
                  const p = PACKS.find((pack) => pack.id === id);
                  const locked = p ? lockedPack(p) : false;
                  const name = id === 'recent' ? t`Recently used` : id === 'emojis' ? t`Emojis` : t(STICKER_PACK_NAMES[id]);
                  const first = p?.stickers[0];
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={locked ? t`${name} (locked)` : name}
                      aria-current={id === current ? 'true' : undefined}
                      title={name}
                      onClick={() => jump(id)}
                      className={cn(
                        'rok-char-idle relative grid size-9 shrink-0 place-items-center rounded-[9px] p-1 text-muted-foreground outline-none transition hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60',
                        id === current && 'bg-surface-3 text-foreground',
                      )}
                    >
                      {id === 'recent' ? (
                        <Clock className="size-5" aria-hidden />
                      ) : id === 'emojis' ? (
                        <SmileIcon className="size-5" aria-hidden />
                      ) : (
                        first && (
                          <ReactionPicture art={{ sticker: first }} stickers={art} className={cn(locked && 'opacity-50 grayscale')} />
                        )
                      )}
                      {locked && <Lock className="absolute right-0.5 bottom-0.5 size-3 text-foreground" aria-hidden />}
                    </button>
                  );
                })}
              </nav>
              {/* Short of a whole number of rows, with or without "Recently used", so part of a row always peeks out and shows the list goes on. */}
              <div
                ref={list}
                onScroll={onScroll}
                className="relative -mx-1 flex max-h-52 min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain px-1"
              >
                {recentArt.length > 0 && (
                  <Section id="recent" refFor={keep} title={t`Recently used`} icon={<Clock className="size-3 shrink-0" aria-hidden />}>
                    <div className="grid grid-cols-4 gap-1">
                      {recentArt.map((a) =>
                        a.sticker ? (
                          stickerPick(a.sticker, false)
                        ) : (
                          <Pick
                            key={recentKey(a)}
                            art={a}
                            label={EMOTES[a.emote].label}
                            stickers={art}
                            disabled={cooling}
                            onPick={pick}
                            onPress={pressed}
                            className="aspect-square w-full p-3"
                          />
                        ),
                      )}
                    </div>
                  </Section>
                )}
                <Section id="emojis" refFor={keep} title={t`Emojis`}>
                  <div className="grid grid-cols-8 gap-0.5">
                    {REACTION_EMOTES.map((emote) => (
                      <Pick
                        key={emote}
                        art={{ emote }}
                        label={EMOTES[emote].label}
                        stickers={art}
                        disabled={cooling}
                        onPick={pick}
                        onPress={pressed}
                        className="size-9 [&>*]:size-7"
                      />
                    ))}
                  </div>
                </Section>
                {PACKS.map((p) => {
                  const locked = lockedPack(p);
                  const how = locked && p.unlockBy ? t(ACHIEVEMENTS[p.unlockBy].how) : null;
                  return (
                    <Section
                      key={p.id}
                      id={p.id}
                      refFor={keep}
                      title={t(STICKER_PACK_NAMES[p.id])}
                      icon={locked ? <Lock className="size-3 shrink-0" aria-hidden /> : null}
                    >
                      {how && (
                        <span className="text-[11px] leading-tight font-semibold text-muted-foreground">
                          <Trans>To unlock: {how}</Trans>
                        </span>
                      )}
                      <div className="grid grid-cols-4 gap-1">{p.stickers.map((sticker) => stickerPick(sticker, locked))}</div>
                    </Section>
                  );
                })}
              </div>
              {canPlace && (
                <div className="flex shrink-0 items-center justify-between gap-3">
                  <label htmlFor={aimId} className="flex cursor-pointer flex-col text-xs font-extrabold leading-tight">
                    <Trans>Pick a spot first</Trans>
                    <span className="font-semibold text-muted-foreground">
                      <Trans>Or drag one onto the board</Trans>
                    </span>
                  </label>
                  <Switch id={aimId} checked={aimFirst} onCheckedChange={reactions.setAimFirst} />
                </div>
              )}
            </>
          ) : (
            <p className="max-w-56 text-xs font-semibold text-muted-foreground">
              <Trans>Reactions are off. Turn them on to see and send them.</Trans>
            </p>
          )}
          <div className="flex shrink-0 items-center justify-between gap-3 border-ink border-t-2 pt-2">
            <label htmlFor={switchId} className="cursor-pointer text-xs font-extrabold">
              <Trans>Show reactions</Trans>
            </label>
            <Switch
              id={switchId}
              checked={on}
              onCheckedChange={(value) => {
                set({ reactions: value });
                track('setting', { key: 'reactions', value });
              }}
            />
          </div>
        </PopoverContent>
      </Popover>
      {drag &&
        createPortal(
          <div
            aria-hidden
            className="pointer-events-none fixed z-50 size-14 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_4px_4px_rgb(0_0_0/0.4)]"
            style={{ left: drag.x, top: drag.y }}
          >
            <ReactionPicture art={drag.art} stickers={art} />
          </div>,
          document.body,
        )}
    </>
  );
}

/** One titled part of the picker's list; the section icons jump to it. */
function Section({
  id,
  refFor,
  title,
  icon,
  children,
}: {
  id: SectionId;
  refFor: (id: SectionId) => (el: HTMLElement | null) => void;
  title: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset ref={refFor(id)} aria-label={title} className="flex min-w-0 shrink-0 flex-col gap-1">
      <legend className="contents">
        <span className="flex items-center gap-1 arcade-label text-[11px] text-muted-foreground">
          {icon}
          {title}
        </span>
      </legend>
      {children}
    </fieldset>
  );
}

/**
 * One emote or sticker in the picker: tap to pick it, or drag it onto the board. Touch can still scroll the list
 * from here (`touch-pan-y`); a finger drags only after holding still (HOLD_MS), so no long-press menu either.
 */
function Pick({
  art,
  label,
  stickers,
  disabled,
  locked = false,
  onPick,
  onPress,
  className,
}: {
  art: ReactionArt;
  label: MessageDescriptor;
  stickers: StickerArt | null;
  disabled: boolean;
  locked?: boolean;
  onPick: (art: ReactionArt) => void;
  onPress: (art: ReactionArt) => (e: ReactPointerEvent) => void;
  className?: string;
}) {
  const { t } = useLingui();
  const name = t(label);
  return (
    <button
      type="button"
      aria-label={locked ? t`${name} (locked)` : name}
      title={name}
      disabled={disabled}
      onClick={() => onPick(art)}
      onPointerDown={onPress(art)}
      onContextMenu={(e) => e.preventDefault()}
      className={cn(
        'grid touch-pan-y select-none place-items-center rounded-xl outline-none transition [-webkit-touch-callout:none] hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-90 disabled:opacity-40 motion-reduce:transition-none motion-reduce:active:scale-100',
        locked && 'grayscale disabled:opacity-30',
        className,
      )}
    >
      <ReactionPicture art={art} stickers={stickers} />
    </button>
  );
}
