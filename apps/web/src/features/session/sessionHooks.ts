import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { SessionView } from '@rok/shared';
import { useEffect } from 'react';
import { isDiscord, loadDiscordSdk } from '@/lib/discord';
import { playSound } from '@/lib/sound';
import { clockAtReceipt } from './clockMath';

const WARN_MS = 10_000;

/** One warning sound when the viewer's running clock drops under ten seconds. */
export function useLowTimeWarning(session: SessionView, receivedAt: number, offset: number): void {
  const mine = session.seats.find((s) => session.yourSeats.includes(s.id) && session.clocks?.[s.clock]?.running);
  const reading = mine ? session.clocks?.[mine.clock] : undefined;
  const ms = reading ? clockAtReceipt(reading.remainingMs, true, receivedAt, session.serverNow, offset) : null;
  useEffect(() => {
    if (ms === null || ms < WARN_MS) return;
    const timer = setTimeout(() => playSound('lowTime'), ms - WARN_MS);
    return () => clearTimeout(timer);
  }, [ms]);
}

/** Inside Discord, shows "Playing Chess, vs Bob" on the player's profile while a game is on. */
export function useRichPresence(session: SessionView, modeLabel: string): void {
  const playing = session.status === 'active' && session.yourSeats.length > 0;
  const opponents = playing
    ? [...new Set(session.seats.filter((s) => s.user && !session.yourSeats.includes(s.id)).map((s) => s.user!.name))].join(', ')
    : '';
  useEffect(() => {
    if (!isDiscord || !playing) return;
    const activity = {
      type: 0,
      details: i18n._(msg`Playing ${modeLabel}`),
      state: opponents ? i18n._(msg`vs ${opponents}`) : undefined,
    };
    loadDiscordSdk()
      .then((sdk) => sdk.commands.setActivity({ activity }))
      .catch((err: unknown) => console.warn('Rich presence unavailable', err));
    return () => {
      loadDiscordSdk()
        .then((sdk) => sdk.commands.setActivity({ activity: { type: 0, details: i18n._(msg`Hanging out`) } }))
        .catch(() => undefined);
    };
  }, [playing, modeLabel, opponents]);
}
