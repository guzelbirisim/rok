import { Trans, useLingui } from '@lingui/react/macro';
import type { ReactionPlace } from '@rok/shared';
import { XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/ui/button';
import { ReactionPicture } from './ReactionPicture';
import { useReactions } from './ReactionsProvider';
import { useStickerArt } from './useStickerArt';

/**
 * Tap to place: after picking a reaction, the next tap anywhere drops it there (on the board, or on its frame
 * from anywhere else). Covers the screen only while picking a spot; Escape or the X cancels.
 */
export function AimLayer() {
  const { t } = useLingui();
  const reactions = useReactions();
  const aiming = reactions?.aiming ?? null;
  const art = useStickerArt(Boolean(aiming?.sticker));
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const cancel = reactions?.aim;

  useEffect(() => {
    if (!cancel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancel]);

  if (!reactions || !aiming) return null;
  const drop = (place: ReactionPlace | undefined) => {
    reactions.aim(null);
    reactions.send(aiming, place);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 touch-none">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t`Drop it here`}
        className="absolute inset-0 cursor-crosshair bg-ink/15 outline-none"
        onPointerMove={(e) => setPointer(e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null)}
        // On click rather than pointer up: the layer is still there to take the click, so it can't reach a square under it.
        onClick={(e) => drop(reactions.placeAt(e.clientX, e.clientY))}
      />
      <div className="absolute top-3 left-1/2 flex w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-2xl border-3 border-ink bg-popover py-1.5 pr-1.5 pl-2 shadow-pop">
        <ReactionPicture art={aiming} stickers={art} className="size-8 shrink-0" />
        <span className="min-w-0 text-sm font-extrabold leading-tight">
          <Trans>Tap where it goes</Trans>
        </span>
        <Button size="sm" variant="secondary" onClick={() => drop(undefined)} className="shrink-0">
          <Trans>Just throw</Trans>
        </Button>
        <Button size="icon-sm" variant="quiet" aria-label={t`Cancel`} onClick={() => reactions.aim(null)} className="shrink-0">
          <XIcon />
        </Button>
      </div>
      {pointer && (
        <div
          aria-hidden
          className="pointer-events-none fixed size-12 -translate-x-1/2 -translate-y-1/2 opacity-80"
          style={{ left: pointer.x, top: pointer.y }}
        >
          <ReactionPicture art={aiming} stickers={art} />
        </div>
      )}
    </div>,
    document.body,
  );
}
