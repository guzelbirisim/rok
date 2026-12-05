import { chaos, otherSide } from '@rok/rules';
import {
  type ChaosCommand,
  type ChaosConfig,
  type ChaosDuelView,
  type Color,
  chaosCommandSchema,
  chaosConfigSchema,
  chaosLabel,
  type GameResult,
  type PlayerInfo,
  TERMINATIONS,
  type Termination,
} from '@rok/shared';
import { type Actor, CommandRejected, type Mode, type SeatAssignment, type SeatSpec } from '../../sessions/types';
import { boardClocks, CLOCK_START_PLY, type DrawState, drawAfter, drawAfterMove } from '../board';
import {
  ABORTED,
  applyDraft,
  type ChaosCore,
  coreReplay,
  coreResult,
  coreView,
  finishDraft,
  playMove,
  resumeCore,
  startCore,
} from './core';

export interface ChaosDuelState extends ChaosCore, DrawState {}

const SEATS: SeatSpec[] = [
  { id: 'white', team: 'white', role: 'player', label: /*i18n*/ 'White', clock: 'white' },
  { id: 'black', team: 'black', role: 'player', label: /*i18n*/ 'Black', clock: 'black' },
];

function colorOf(actor: Actor | null): Color | null {
  if (actor?.seatIds.includes('white')) return 'white';
  if (actor?.seatIds.includes('black')) return 'black';
  return null;
}

/** Moves played; clocks run and abort ends once both sides have moved. */
const plies = (state: ChaosDuelState) => state.game?.history.length ?? 0;

const withGame = (state: ChaosDuelState, game: chaos.ChaosGame): ChaosDuelState => ({ ...state, game, drawOffer: null });

/** Ends the game for `loser` the engine's way. In the draft nobody played, and leaving before both moved calls it off. */
function lose(state: ChaosDuelState, loser: Color, reason: 'resigned' | 'timeout' | 'abandoned'): ChaosDuelState {
  if (!state.game || (reason === 'abandoned' && plies(state) < CLOCK_START_PLY)) return { ...state, end: ABORTED, drawOffer: null };
  return withGame(state, chaos.resign(state.game, loser, reason));
}

const userPlayer = (seats: SeatAssignment[], color: Color): PlayerInfo => {
  const user = seats.find((s) => s.seatId === color)?.user;
  return user ? { kind: 'user', user } : { kind: 'external', name: 'Empty seat' };
};

const isTermination = (reason: string): reason is Termination => (TERMINATIONS as readonly string[]).includes(reason);

/**
 * Chaos Duel: Rok's own engine with the picked (or rolled) mutators, white against black. With
 * Draft, both sides buy and place their armies in secret first (DRAFT_SECONDS, then auto-complete).
 * Clocks start once both sides have moved, like Classic, and friendly games may keep playing after
 * a flag. Fog views come from the engine per viewer, so nobody is sent squares they can't see.
 */
export const chaosMode: Mode<ChaosConfig, ChaosDuelState, ChaosCommand, ChaosDuelView> = {
  id: 'chaos',
  configSchema: chaosConfigSchema,
  commandSchema: chaosCommandSchema,

  seats: () => SEATS,
  minOccupied: () => 2,
  clocks: (config) => boardClocks(config.timeControl),

  placePlayers(config, _count, ctx) {
    const first = config.color === 'random' ? (ctx.random() < 0.5 ? 'white' : 'black') : config.color;
    return [first, otherSide(first)];
  },

  init: (config, _occupied, ctx) => ({ ...startCore('duel', config.mutators, chaos.DUEL_ARMIES, ctx), drawOffer: null, drawOffers: 0 }),

  // Moves carry their ply, draw answers their offer, and draft commands replace what they set.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const color = colorOf(actor);
    if (!color) throw new CommandRejected('not_your_turn', /*i18n*/ "You're not playing in this game");
    if (coreResult(state)) throw new CommandRejected('conflict', /*i18n*/ 'This game is over');
    switch (command.type) {
      case 'move': {
        const next = playMove(state, color, command.id, command.ply, ctx.now);
        const ended = next.game?.outcome != null;
        return { state: { ...next, drawOffer: drawAfterMove(state.drawOffer, color, ended) }, turnEndedFor: [color] };
      }
      case 'resign':
        return { state: lose(state, color, 'resigned') };
      case 'abort':
        if (plies(state) >= CLOCK_START_PLY) throw new CommandRejected('conflict', /*i18n*/ 'Too late to abort. You can resign instead.');
        return { state: { ...state, end: ABORTED, drawOffer: null } };
      case 'draw': {
        if (!state.game) throw new CommandRejected('conflict', /*i18n*/ 'Finish the draft first');
        const next = drawAfter(state, color, command, /*i18n*/ 'You already offered a draw');
        return { state: next === 'agreed' ? withGame(state, chaos.drawGame(state.game)) : { ...state, ...next } };
      }
      case 'buy':
      case 'place':
      case 'ready':
        return { state: applyDraft(state, color, command, ctx.now) };
    }
  },

  runningClocks: (state) => (state.game && !coreResult(state) && plies(state) >= CLOCK_START_PLY ? [state.game.position.turn] : []),

  deadline: (state) => state.draft?.deadlineAt ?? null,
  onDeadline: (state, ctx) => ({ state: finishDraft(state, ctx.now) }),

  // No time gifts during the draft: nothing is on the board and no clock runs yet.
  keepPlaying: {
    opponentClock: (seatId, state) => (state.draft ? null : seatId === 'white' ? 'black' : seatId === 'black' ? 'white' : null),
  },

  onFlag: (state, clock) => ({ state: lose(state, clock === 'black' ? 'black' : 'white', 'timeout') }),

  onAbandon: (state, seatId) => ({ state: lose(state, seatId === 'black' ? 'black' : 'white', 'abandoned') }),

  onResume: (state, pausedMs) => resumeCore(state, pausedMs),

  onAdjudicate: (state, result) => ({ ...state, end: result, drawOffer: null }),

  result: coreResult,

  view(state, viewer) {
    const you = colorOf(viewer);
    return {
      ...coreView(state, you, viewer === null),
      drawOffer: state.drawOffer?.by ?? null,
      drawOfferId: state.drawOffer?.id ?? null,
      canAbort: !coreResult(state) && plies(state) < CLOCK_START_PLY,
    };
  },

  records(state, ctx) {
    if (!state.game || !state.startFen || ctx.result.kind === 'aborted') return [];
    const { result, config } = ctx;
    const gameResult: GameResult = result.kind === 'draw' ? '1/2-1/2' : result.winners.includes('white') ? '1-0' : '0-1';
    const mutators = state.config;
    return [
      {
        mode: 'chaos',
        origin: 'live',
        white: userPlayer(ctx.seats, 'white'),
        black: userPlayer(ctx.seats, 'black'),
        timeControl: config.timeControl,
        initialFen: state.startFen,
        moves: state.game.history.map((entry) => entry.id),
        moveTimes: state.moveTimes,
        result: gameResult,
        termination: isTermination(result.reason) ? result.reason : 'unknown',
        source: null,
        sessionId: ctx.sessionId,
        guildId: ctx.guildId,
        createdAt: ctx.startedAt,
        endedAt: ctx.endedAt,
        replay: coreReplay(state),
        meta: {
          chaos: {
            variant: mutators.variant,
            guests: mutators.guests,
            fog: mutators.fog,
            draft: mutators.draft,
            label: `Chaos · ${chaosLabel(mutators)}`,
            reason: result.reason,
          },
        },
      },
    ];
  },
};
