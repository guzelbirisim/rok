// Part of the lazy telemetry runtime: taps on one screen. Taps on nothing interactive and bursts of repeated taps point
// at things that look tappable but aren't, or that don't answer fast enough.
import type { TelemetryTapTarget } from '@rok/shared';

/** This many taps on one element within `RAGE_WINDOW_MS` is a burst. */
export const RAGE_TAPS = 3;
export const RAGE_WINDOW_MS = 1000;

export interface Tap {
  /** Identity of the tapped element (the interactive one it's inside, or the element itself). */
  key: unknown;
  interactive: boolean;
  target: TelemetryTapTarget;
}

/** The taps on the current screen. Times are ms since the screen opened, counting only time it was visible. */
export class ScreenTaps {
  taps = 0;
  deadTaps = 0;
  rageTaps = 0;
  /** When the first tap on something interactive came, if one did. */
  firstTap: number | null = null;
  private burst: { key: unknown; times: number[]; counted: boolean } | null = null;

  /** Counts a tap; returns true when it makes a burst (once per burst). */
  tap(tap: Tap, at: number): boolean {
    this.taps++;
    if (!tap.interactive) this.deadTaps++;
    else this.firstTap ??= at;
    const burst = this.burst && this.burst.key === tap.key ? this.burst : { key: tap.key, times: [] as number[], counted: false };
    this.burst = burst;
    burst.times = [...burst.times.filter((t) => at - t < RAGE_WINDOW_MS), at];
    // A pause longer than the window starts a new burst on the same element.
    if (burst.times.length === 1) burst.counted = false;
    if (burst.counted || burst.times.length < RAGE_TAPS) return false;
    burst.counted = true;
    this.rageTaps++;
    return true;
  }
}

/** Elements that do something when tapped: controls, links, board squares, dialog backdrops that close them. */
const INTERACTIVE = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  '[contenteditable]',
  '[data-square]',
  '[draggable="true"]',
  '[data-slot$="overlay"]',
  '[tabindex]:not([tabindex="-1"])',
  ...['button', 'link', 'tab', 'radio', 'checkbox', 'switch', 'slider', 'menuitem', 'menuitemradio', 'option', 'combobox'].map(
    (role) => `[role="${role}"]`,
  ),
].join(',');
const CONTROL =
  'input, select, textarea, label, [role=tab], [role=radio], [role=checkbox], [role=switch], [role=slider], [role^=menuitem], [role=option], [role=combobox]';

/** What was tapped: the interactive element it's inside (or a pointer-cursor element), else the element itself. */
export function describeTap(el: Element): Tap {
  const hit = el.closest(INTERACTIVE);
  if (hit) {
    const target: TelemetryTapTarget = hit.matches('[data-square]')
      ? 'square'
      : hit.matches('a[href], [role=link]')
        ? 'link'
        : hit.matches(CONTROL)
          ? 'control'
          : hit.matches('button, [role=button]')
            ? 'button'
            : 'other';
    return { key: hit, interactive: true, target };
  }
  // Cards and rows with an onClick show a pointer; the cursor is inherited, so the tapped element tells.
  if (getComputedStyle(el).cursor === 'pointer') return { key: el, interactive: true, target: 'other' };
  const image = el.closest('img, svg, picture, canvas, video');
  const text = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  return { key: image ?? el, interactive: false, target: image ? 'image' : text ? 'text' : 'other' };
}
