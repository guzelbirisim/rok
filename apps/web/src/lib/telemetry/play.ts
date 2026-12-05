// Pure mappers from game data to telemetry props. Only features import this (not the shell), so it may
// use @rok/shared at runtime.
import {
  bucket,
  COUNT_EDGES,
  type ModeSetup,
  SECONDS_EDGES,
  type SessionView,
  type TelemetryEventProps,
  type TimeControl,
} from '@rok/shared';

/** `3+2` for whole minutes and seconds, `untimed`, or `custom` for anything else (30 s bullet, odd clocks). */
export function timePreset(tc: TimeControl | null | undefined): string | undefined {
  if (tc === undefined) return undefined;
  if (tc === null) return 'untimed';
  const minutes = tc.initialMs / 60_000;
  const seconds = tc.incrementMs / 1000;
  return Number.isInteger(minutes) && Number.isInteger(seconds) && minutes < 100 && seconds < 100 ? `${minutes}+${seconds}` : 'custom';
}

/** Lowercase dashed words (`fifty-move`), or `other` for anything that isn't a short code. */
export function reasonSlug(reason: string): string {
  const slug = reason.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
  return /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 48 && !/\d{6}/.test(slug) ? slug : 'other';
}

function configTime(config: object): string | undefined {
  return 'timeControl' in config ? timePreset(config.timeControl as TimeControl | null) : undefined;
}

/** What `setup_change` sends for a lobby pick: the mode, its clock and color when it has them. */
export function setupProps(setup: ModeSetup): TelemetryEventProps['setup_change'] {
  const color = 'color' in setup.config ? setup.config.color : undefined;
  return { mode: setup.mode, time: configTime(setup.config), color };
}

/** Moves played so far, whatever shape the mode's view has (one board, several, or a ply counter). */
export function pliesOf(game: unknown): number {
  if (typeof game !== 'object' || game === null) return 0;
  if ('ply' in game && typeof game.ply === 'number') return game.ply;
  if ('moves' in game && Array.isArray(game.moves)) return game.moves.length;
  if ('boards' in game && typeof game.boards === 'object' && game.boards !== null)
    return Object.values(game.boards).reduce<number>((sum, board) => sum + pliesOf(board), 0);
  return 0;
}

export function gameStartProps(view: SessionView): TelemetryEventProps['game_start'] {
  const seats = view.seats.filter((s) => s.user).length;
  const botLevel = view.mode === 'vote' && view.config.opponent === 'computer' ? view.config.engineLevel : undefined;
  return { mode: view.mode, time: configTime(view.config), seats: Math.min(16, Math.max(1, seats)), botLevel };
}

export function gameEndProps(view: SessionView, outcome: 'win' | 'loss' | 'draw' | 'aborted' | 'watched'): TelemetryEventProps['game_end'] {
  const seconds = view.startedAt && view.endedAt ? (view.endedAt - view.startedAt) / 1000 : 0;
  return {
    mode: view.mode,
    reason: reasonSlug(view.result?.reason ?? 'other'),
    outcome: outcome === 'watched' ? 'watching' : outcome,
    duration: bucket(seconds, SECONDS_EDGES),
    plies: bucket(pliesOf(view.game), COUNT_EDGES),
  };
}

/** Chaos games: the mutators as played (after a roll), and which format. */
export function chaosProps(view: SessionView): TelemetryEventProps['chaos'] | null {
  if ((view.mode !== 'chaos' && view.mode !== 'chaosffa') || !view.game) return null;
  // The game's config is the rolled-out engine config, so a rolled game reports what was actually played.
  const { variant, guests, fog, draft } = view.game.config;
  const queue = view.mode === 'chaos' && view.config.winnerStays === true;
  return {
    format: view.mode === 'chaosffa' ? 'ffa' : queue ? 'queue' : 'duel',
    variant,
    guests,
    fog,
    draft,
    rolled: view.game.rolled,
  };
}
