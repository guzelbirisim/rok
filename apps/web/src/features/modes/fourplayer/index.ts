import type { Tint } from '@/ui/kit/tints';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';

/** Seat accents match the armies; Teams pairs get the color between their two armies. */
const TEAM_TINTS: Record<string, Tint> = {
  red: 'coral',
  blue: 'blue',
  yellow: 'yellow',
  green: 'green',
  'red-yellow': 'orange',
  'blue-green': 'sky',
};

export const fourplayerInfo: ModeInfo<'fourplayer'> = {
  id: 'fourplayer',
  label: '4 Player Chess',
  blurb: 'Four armies, one board',
  illustration: 'fourLeafClover',
  tint: 'fourplayer',
  seatsLabel: '4 players',
  start: 'table',
  defaultConfig: { variant: 'ffa', timeControl: { initialMs: 10 * 60_000, incrementMs: 0 } },
  describeConfig: (config) => `${config.variant === 'teams' ? 'Teams' : 'Free for all'} · ${describeTimeControl(config.timeControl)}`,
  minPlayers: (config) => (config.variant === 'teams' ? 4 : 3),
  ownsSeats: true,
  activeSeats: (session, game) => (session.status === 'active' && game.turn ? [game.turn] : []),
  teamTint: (team) => TEAM_TINTS[team] ?? 'fourplayer',
};
