import type { MessageDescriptor } from '@lingui/core';
import { Trans, useLingui } from '@lingui/react/macro';
import { COSMETICS, REACTION_EMOTES, type ReactionArt, STICKER_IDS, STICKERS, type StickerPackId } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Lock, SmileIcon, SmilePlusIcon } from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ACHIEVEMENTS } from '@/features/profile/achievementCatalog';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover';
import { Switch } from '@/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/tabs';
import { Tip } from '@/ui/tooltip';
import { EMOTES, STICKER_LABELS, STICKER_PACK_NAMES } from './emotes';
import { ReactionPicture } from './ReactionPicture';
import { useReactions } from './ReactionsProvider';
import { type StickerUrls, useStickerArt } from './useStickerArt';

/** Sticker packs in registry order, each with its stickers and how it's unlocked. */
const PACKS = COSMETICS.flatMap((c) =>
  c.kind === 'stickers'
    ? [
        {
          id: c.id as StickerPackId,
          free: c.source.type === 'free',
          unlockBy: c.source.type === 'achievement' ? c.source.achievementId : null,
          stickers: STICKER_IDS.filter((s) => STICKERS[s] === c.id),
        },
      ]
    : [],
);

/** A pointer that moved this far (px) from where it went down is dragging, not tapping. */
const DRAG_PX = 8;

interface Drag {
  art: ReactionArt;
  x: number;
  y: number;
}

/**
 * The game header's reaction button: emotes and sticker packs that stay open for quick taps, and the switch
 * that turns reactions on or off right there. Where the board can take a spot, a pick is dropped with a tap on
 * the spot ("Pick a spot first", on by default) or dragged straight onto it; otherwise it's thrown at once.
 */
export function ReactionButton() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const reactions = useReactions();
  const set = useSettings((s) => s.set);
  const switchId = useId();
  const aimId = useId();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('emotes');
  const [drag, setDrag] = useState<Drag | null>(null);
  const mine = useQuery({ ...trpc.cosmetics.mine.queryOptions(), enabled: open });
  const art = useStickerArt(open);
  const start = useRef<{ art: ReactionArt; x: number; y: number; id: number } | null>(null);
  const dragged = useRef(false);

  // While a pointer that went down on a pick is held: past DRAG_PX it drags a copy; letting go drops it there.
  const placeAt = reactions?.placeAt;
  const send = reactions?.send;
  useEffect(() => {
    if (!placeAt || !send) return;
    const move = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.id) return;
      if (!dragged.current && Math.hypot(e.clientX - s.x, e.clientY - s.y) < DRAG_PX) return;
      dragged.current = true;
      setDrag({ art: s.art, x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.id) return;
      start.current = null;
      if (!dragged.current) return;
      setDrag(null);
      setOpen(false);
      const place = placeAt(e.clientX, e.clientY);
      if (place) send(s.art, place);
    };
    const cancel = () => {
      start.current = null;
      dragged.current = false;
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [placeAt, send]);

  if (!reactions) return null;
  const { on, cooling, canPlace, aimFirst } = reactions;
  const owned = mine.data?.owned;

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
    start.current = { art: picked, x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <Tip label={t`Reactions`}>
          <PopoverTrigger asChild>
            <Button variant="quiet" size="icon-sm" aria-label={t`Reactions`}>
              {on ? <SmilePlusIcon /> : <SmileIcon className="opacity-50" />}
            </Button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent className={cn('flex w-[19.5rem] flex-col gap-2 p-2.5', drag && 'pointer-events-none opacity-0')}>
          {on ? (
            <Tabs value={tab} onValueChange={setTab} className="gap-2">
              <TabsList className="w-full">
                <TabsTrigger value="emotes" className="flex-1 px-2">
                  <Trans>Emojis</Trans>
                </TabsTrigger>
                <TabsTrigger value="stickers" className="flex-1 px-2">
                  <Trans>Stickers</Trans>
                </TabsTrigger>
              </TabsList>
              <TabsContent value="emotes">
                <fieldset aria-label={t`Send a reaction`} className="grid min-w-0 grid-cols-8 gap-0.5">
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
                </fieldset>
              </TabsContent>
              <TabsContent value="stickers" className="flex flex-col gap-2">
                {PACKS.map((pack) => {
                  const locked = owned ? !owned.includes(pack.id) : !pack.free;
                  const how = locked && pack.unlockBy ? t(ACHIEVEMENTS[pack.unlockBy].how) : null;
                  return (
                    <fieldset key={pack.id} aria-label={t(STICKER_PACK_NAMES[pack.id])} className="flex min-w-0 flex-col gap-1">
                      <legend className="contents">
                        <span className="flex items-center gap-1 arcade-label text-[11px] text-muted-foreground">
                          {locked && <Lock className="size-3 shrink-0" aria-hidden />}
                          {t(STICKER_PACK_NAMES[pack.id])}
                        </span>
                      </legend>
                      {how && (
                        <span className="text-[11px] leading-tight font-semibold text-muted-foreground">
                          <Trans>To unlock: {how}</Trans>
                        </span>
                      )}
                      <div className="grid grid-cols-6 gap-0.5">
                        {pack.stickers.map((sticker) => (
                          <Pick
                            key={sticker}
                            art={{ sticker }}
                            label={STICKER_LABELS[sticker]}
                            stickers={art}
                            disabled={cooling || locked}
                            locked={locked}
                            onPick={pick}
                            onPress={pressed}
                            className="size-12 p-0.5"
                          />
                        ))}
                      </div>
                    </fieldset>
                  );
                })}
              </TabsContent>
              {canPlace && (
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor={aimId} className="flex cursor-pointer flex-col text-xs font-extrabold leading-tight">
                    <Trans>Pick a spot first</Trans>
                    <span className="font-semibold text-muted-foreground">
                      <Trans>Or drag one onto the board</Trans>
                    </span>
                  </label>
                  <Switch id={aimId} checked={aimFirst} onCheckedChange={reactions.setAimFirst} />
                </div>
              )}
            </Tabs>
          ) : (
            <p className="max-w-56 text-xs font-semibold text-muted-foreground">
              <Trans>Reactions are off. Turn them on to see and send them.</Trans>
            </p>
          )}
          <div className="flex items-center justify-between gap-3 border-ink border-t-2 pt-2">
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

/** One emote or sticker in the picker: tap to pick it, or drag it onto the board. */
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
  stickers: StickerUrls | null;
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
      className={cn(
        'grid touch-none place-items-center rounded-xl outline-none transition hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-90 disabled:opacity-40 motion-reduce:transition-none motion-reduce:active:scale-100',
        locked && 'grayscale disabled:opacity-30',
        className,
      )}
    >
      <ReactionPicture art={art} stickers={stickers} />
    </button>
  );
}
