// Part of the lazy telemetry runtime: the current screen, how long it was seen, its taps, and the context settings
// changes and help opens carry.
import { bucket, COUNT_EDGES, MS_EDGES, SECONDS_EDGES, type TelemetryCue, type TelemetryEventProps } from '@rok/shared';
import type { GameMoment } from './context';
import { ScreenTaps, type Tap } from './taps';

/** Leaving a screen within this much visible time is a bounce. */
export const BOUNCE_MS = 2000;
/** A long task or socket drop this recent may explain why the app was hidden or closed. */
export const TROUBLE_WINDOW_MS = 10_000;

/** One screen at a time; `now` is performance time. Only time the page was visible counts. */
export class Screens {
  route: string;
  /** The screen before this one. */
  from: string | undefined;
  /** When this screen opened (performance time). */
  openedAt: number;
  private taps = new ScreenTaps();
  private shownMs = 0;
  private shownSince: number | null;
  private readonly now: () => number;

  constructor(route: string, now: () => number, visible: boolean) {
    this.now = now;
    this.route = route;
    this.openedAt = now();
    this.shownSince = visible ? this.openedAt : null;
  }

  visibleMs(): number {
    return this.shownMs + (this.shownSince === null ? 0 : this.now() - this.shownSince);
  }

  setVisible(visible: boolean): void {
    const t = this.now();
    if (visible) this.shownSince ??= t;
    else if (this.shownSince !== null) {
      this.shownMs += t - this.shownSince;
      this.shownSince = null;
    }
  }

  /** Counts a tap; true when it completes a burst of repeated taps. */
  tap(tap: Tap): boolean {
    return this.taps.tap(tap, this.visibleMs());
  }

  /** What `screen_leave` sends for this screen as it stands. */
  leave(): TelemetryEventProps['screen_leave'] {
    const shown = this.visibleMs();
    const { taps } = this;
    return {
      route: this.route,
      stay: bucket(shown / 1000, SECONDS_EDGES),
      bounce: shown < BOUNCE_MS,
      taps: bucket(taps.taps, COUNT_EDGES),
      deadTaps: bucket(taps.deadTaps, COUNT_EDGES),
      rageTaps: bucket(taps.rageTaps, COUNT_EDGES),
      firstTap: taps.firstTap === null ? undefined : bucket(taps.firstTap, MS_EDGES),
    };
  }

  /** Moves to `next`; returns what `screen_leave` sends for the screen left. */
  open(next: string): TelemetryEventProps['screen_leave'] {
    const left = this.leave();
    const visible = this.shownSince !== null;
    this.from = this.route;
    this.route = next;
    this.openedAt = this.now();
    this.taps = new ScreenTaps();
    this.shownMs = 0;
    this.shownSince = visible ? this.openedAt : null;
    return left;
  }

  /** Time on this screen, bucketed. */
  onScreen(): (typeof SECONDS_EDGES)[number] {
    return bucket(this.visibleMs() / 1000, SECONDS_EDGES);
  }
}

type SettingContext = Pick<TelemetryEventProps['setting'], 'cue' | 'cueAgo' | 'from' | 'onScreen' | 'phase'>;

/** What a settings change carries: the last cue and how long ago, the screen before, time here, and the game's phase. */
export function settingContext(screens: Screens, cue: { cue: TelemetryCue; ago: number } | null, game: GameMoment | null): SettingContext {
  return {
    cue: cue?.cue,
    cueAgo: cue ? bucket(cue.ago, MS_EDGES) : undefined,
    from: screens.from,
    onScreen: screens.onScreen(),
    phase: game?.phase ?? 'none',
  };
}

type GameContext = Pick<TelemetryEventProps['app_hidden'], 'phase' | 'plies' | 'gameTime' | 'lag' | 'wsDrop'>;

/**
 * The game on screen as the app hides or closes, and whether the page stalled or the socket dropped just before.
 * `now` and the trouble times are performance time; `wallNow` and the game's start are epoch ms.
 */
export function gameContext(
  game: GameMoment | null,
  { now, wallNow, longTaskAt, wsCloseAt }: { now: number; wallNow: number; longTaskAt: number | null; wsCloseAt: number | null },
): GameContext {
  const playing = game?.phase === 'playing';
  return {
    phase: game?.phase ?? 'none',
    plies: game ? bucket(game.plies, COUNT_EDGES) : undefined,
    gameTime: playing && game.startedAt !== null ? bucket((wallNow - game.startedAt) / 1000, SECONDS_EDGES) : undefined,
    lag: longTaskAt !== null && now - longTaskAt <= TROUBLE_WINDOW_MS,
    wsDrop: wsCloseAt !== null && now - wsCloseAt <= TROUBLE_WINDOW_MS,
  };
}
