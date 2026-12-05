import { useEffect, useMemo } from 'react';
import { playSound, type SoundName } from '@/lib/sound';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { type EffectLevel, useSettings } from '@/stores/settings';
import type { CaptureTier } from './boardFx';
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
  level: EffectLevel;
  /** Blasts and sparkles show: Effects is on and the device doesn't ask for reduced motion. */
  visible: boolean;
  /** A promoted piece arcs in: effects are visible and piece animation is on. */
  arcs: boolean;
  /** A capture going off on `square` (shaking `shake`, the board, for the heavy ones). */
  blast(square: Element | null | undefined, tier: CaptureTier, options?: { atomic?: boolean; shake?: Element | null }): void;
  /** A promoted piece landing on `square`: a twinkle and a chime (with `sound`), unless Effects is off. */
  promoted(square: Element | null | undefined, sound: boolean): void;
  /** The capture sound: the tier's own, or the plain one with Effects off. Reduced motion keeps the tier sounds. */
  captureSound(tier: CaptureTier): SoundName;
}

/**
 * The capture and promotion effects of a board, following the Effects setting (Big, Small, Off) and reduced
 * motion. The animation code is a small lazy chunk, fetched once a board with visible effects mounts.
 */
export function useBoardFx(): BoardFx {
  const level = useSettings((s) => s.effects);
  const pieceAnimation = useSettings((s) => s.pieceAnimation);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const visible = level !== 'off' && !reduced;

  useEffect(() => {
    if (visible) loadFx().catch(() => undefined);
  }, [visible]);

  return useMemo<BoardFx>(() => {
    const small = level === 'small';
    return {
      level,
      visible,
      arcs: visible && pieceAnimation,
      blast(square, tier, options = {}) {
        if (!visible || !square) return;
        // Measured now, before anything moves; the chunk is almost always loaded already.
        const rect = square.getBoundingClientRect();
        loadFx()
          .then((fx) => fx.playBlast(rect, tier, { small, atomic: options.atomic, shake: options.shake }))
          .catch((err: unknown) => console.warn('Effects unavailable', err));
      },
      promoted(square, sound) {
        if (level === 'off') return;
        if (sound) playSound('promote');
        if (!visible || !square) return;
        const rect = square.getBoundingClientRect();
        loadFx()
          .then((fx) => fx.playSparkle(rect, small))
          .catch((err: unknown) => console.warn('Effects unavailable', err));
      },
      captureSound: (tier) => (level === 'off' ? 'capture' : tier),
    };
  }, [level, visible, pieceAnimation]);
}
