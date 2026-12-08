import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useEffect, useRef, useState } from 'react';
import { playSound } from '@/lib/sound';
import type { TurnCue, TurnKind } from '@/ui/kit/TurnCue';
import { shouldChime } from './turnChime';

/**
 * The "it's your turn" cue for one game. `kind` is what the viewer has to do now, null while it isn't
 * their turn (and for spectators). `live` is false before the game starts and after it ends.
 *
 * - The cue plays when the turn arrives, when the game opens on your turn, and again when you come back
 *   to a page that was hidden or unfocused when the turn arrived.
 * - The `yourTurn` chime follows `shouldChime`, never for the first turn after the game opens (the game
 *   start sound covers it) and never when `quiet` (another alert already sounds, like a brain's call).
 * - While the page is hidden on your turn, the tab title says so.
 */
export function useTurnCue(
  kind: TurnKind | null,
  { live, busy, quiet = false }: { live: boolean; busy: boolean; quiet?: boolean },
): TurnCue | null {
  const [key, setKey] = useState(0);
  // undefined: no turn seen yet in this game, so the first one doesn't chime.
  const before = useRef<TurnKind | null | undefined>(undefined);
  const endedAt = useRef(0);
  const missed = useRef(false);
  const current = live ? kind : null;

  useEffect(() => {
    if (!live) {
      before.current = undefined;
      return;
    }
    const was = before.current;
    before.current = kind;
    if (kind === null) {
      // Waiting starts when your turn ends, or when the game opens on someone else's turn.
      if (was !== null) endedAt.current = Date.now();
      return;
    }
    if (was === kind) return;
    setKey((k) => k + 1);
    const looked = document.visibilityState === 'hidden' || !document.hasFocus();
    missed.current = looked;
    if (was === undefined || quiet) return;
    if (shouldChime({ away: looked, waitedMs: Date.now() - endedAt.current, busy })) playSound('yourTurn');
  }, [live, kind, busy, quiet]);

  useEffect(() => {
    if (!current) return;
    const base = document.title;
    const label = i18n._(current === 'pick' ? msg`Pick a piece` : msg`Your move`);
    const sync = () => {
      document.title = document.visibilityState === 'hidden' ? `${label} · ${base}` : base;
      if (missed.current && document.visibilityState === 'visible' && document.hasFocus()) {
        missed.current = false;
        setKey((k) => k + 1);
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
      document.title = base;
    };
  }, [current]);

  return current ? { kind: current, key } : null;
}
