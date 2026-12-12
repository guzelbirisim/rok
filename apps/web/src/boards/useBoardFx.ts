import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { playSound, type SoundName } from '@/lib/sound';
import { noteCue } from '@/lib/telemetry/context';
import { useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { type CaptureTier, effectsPackOn } from './boardFx';
import type * as Fx from './fx/blasts';

type FxModule = typeof Fx;
let loading: Promise<FxModule> | null = null;

function loadFx(): Promise<FxModule> {
  loading ??= import('./fx/blasts').catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

export interface BoardFx {
  /** The viewer owns and has equipped a capture effects pack: tiered blasts and sounds instead of the plain capture. */
  pack: boolean;
  /** The pack's blasts and sparkles show: it's on and the device doesn't ask for reduced motion. */
  visible: boolean;
  /** A capture going off on `square` (shaking `shake`, the board, for the heavy ones). Nothing without a visible pack. */
  blast(square: Element | null | undefined, tier: CaptureTier, options?: { atomic?: boolean; shake?: Element | null }): void;
  /** A promoted piece landing on `square`: with the pack, a twinkle and a chime (with `sound`). */
  promoted(square: Element | null | undefined, sound: boolean): void;
  /** The capture sound: the pack's tier sound, or the plain one. Reduced motion keeps the pack's sounds. */
  captureSound(tier: CaptureTier): SoundName;
}

/**
 * A board's capture effects. By default a capture is just the plain sound (and the rail flight); the tiered
 * blasts are a cosmetic, played only while the viewer owns and has equipped the pack. The animation code is a
 * small lazy chunk, fetched once a board with a visible pack mounts.
 */
export function useBoardFx(): BoardFx {
  const equipped = useSettings((s) => s.effectsPack);
  const trpc = useTRPC();
  const signedIn = useSession((s) => s.status === 'signedIn');
  // Only someone who picked a pack asks; everyone else never queries for it.
  const mine = useQuery({ ...trpc.cosmetics.mine.queryOptions(), enabled: signedIn && equipped !== null });
  const pack = effectsPackOn(equipped, mine.data?.owned ?? null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const visible = pack && !reduced;

  useEffect(() => {
    if (visible) loadFx().catch(() => undefined);
  }, [visible]);

  return useMemo<BoardFx>(
    () => ({
      pack,
      visible,
      blast(square, tier, options = {}) {
        if (!visible || !square) return;
        noteCue('captureFx');
        // Measured now, before anything moves; the chunk is almost always loaded already.
        const rect = square.getBoundingClientRect();
        loadFx()
          .then((fx) => fx.playBlast(rect, tier, { atomic: options.atomic, shake: options.shake }))
          .catch((err: unknown) => console.warn('Effects unavailable', err));
      },
      promoted(square, sound) {
        if (!pack) return;
        if (sound) playSound('promote');
        if (!visible || !square) return;
        const rect = square.getBoundingClientRect();
        loadFx()
          .then((fx) => fx.playSparkle(rect))
          .catch((err: unknown) => console.warn('Effects unavailable', err));
      },
      captureSound: (tier) => (pack ? tier : 'capture'),
    }),
    [pack, visible],
  );
}
