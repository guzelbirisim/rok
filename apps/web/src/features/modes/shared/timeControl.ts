import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { TimeControl } from '@rok/shared';

export type TimeCategory = 'bullet' | 'blitz' | 'rapid' | 'untimed';

export interface TimePreset {
  id: string;
  category: TimeCategory;
  timeControl: TimeControl | null;
}

const preset = (minutes: number, incrementSeconds: number, category: TimeCategory): TimePreset => ({
  id: `${minutes}+${incrementSeconds}`,
  category,
  timeControl: { initialMs: minutes * 60_000, incrementMs: incrementSeconds * 1000 },
});

/** The time controls offered in setup pickers, fastest first. */
export const TIME_PRESETS: readonly TimePreset[] = [
  preset(1, 0, 'bullet'),
  preset(2, 1, 'bullet'),
  preset(3, 0, 'blitz'),
  preset(3, 2, 'blitz'),
  preset(5, 0, 'blitz'),
  preset(10, 0, 'rapid'),
  preset(15, 10, 'rapid'),
  { id: 'untimed', category: 'untimed', timeControl: null },
];

/** A speed's name; 'untimed' is Chill. */
export const CATEGORY_LABEL: Record<TimeCategory, MessageDescriptor> = {
  bullet: msg`Bullet`,
  blitz: msg`Blitz`,
  rapid: msg`Rapid`,
  untimed: msg`Chill`,
};

/** '3+2', or '½+0' for 30 seconds. */
export function clockText(tc: TimeControl): string {
  const minutes = tc.initialMs / 60_000;
  const base = minutes === 0.5 ? '½' : minutes === 0.25 ? '¼' : String(Number.isInteger(minutes) ? minutes : minutes.toFixed(1));
  return `${base}+${Math.round(tc.incrementMs / 1000)}`;
}

/** '3+2', or 'No clock'. */
export function describeTimeControl(tc: TimeControl | null): MessageDescriptor {
  if (!tc) return msg`No clock`;
  const clock = clockText(tc);
  return msg`${clock}`;
}

/** The preset matching `tc`, if any. */
export function presetOf(tc: TimeControl | null): TimePreset | undefined {
  return TIME_PRESETS.find((p) =>
    p.timeControl === null || tc === null
      ? p.timeControl === tc
      : p.timeControl.initialMs === tc.initialMs && p.timeControl.incrementMs === tc.incrementMs,
  );
}
