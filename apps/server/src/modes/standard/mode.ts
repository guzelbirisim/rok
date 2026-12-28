import { moveToUci, otherSide, START_FEN } from '@rok/rules';
import {
  type Color,
  type PlayerInfo,
  ratedClock,
  type StandardCommand,
  type StandardConfig,
  type StandardView,
  standardCommandSchema,
  standardConfigSchema,
} from '@rok/shared';
import { type Actor, type Applied, CommandRejected, type Mode, type SeatAssignment, type SeatSpec } from '../../sessions/types';
import {
  type BoardGame,
  boardBasics,
  boardClocks,
  boardRecord,
  boardResult,
  CLOCK_START_PLY,
  canAskUndo,
  createBoards,
  type DrawState,
  drawAfter,
  drawAfterMove,
  outcomeOf,
  runningBoardClock,
  turnOf,
  UNDO_CLEARED,
  type UndoState,
  undoAfter,
  winFor,
} from '../board';

export { CLOCK_START_PLY };

export interface StandardState extends BoardGame, DrawState, UndoState {
  /** Takebacks each side asked for and got, for the stored game. Missing in sessions persisted before it existed. */
  takebacksTaken?: Record<Color, number>;
}

const SEATS: SeatSpec[] = [
  { id: 'white', team: 'white', role: 'player', label: /*i18n*/ 'White', clock: 'white' },
  { id: 'black', team: 'black', role: 'player', label: /*i18n*/ 'Black', clock: 'black' },
];

const board = createBoards<StandardState>();

function colorOf(actor: Actor): Color | null {
  if (actor.seatIds.includes('white')) return 'white';
  if (actor.seatIds.includes('black')) return 'black';
  return null;
}

const end = (state: StandardState, result: Parameters<typeof board.end>[1], termination: Parameters<typeof board.end>[2]) =>
  board.end(state, result, termination, { drawOffer: null, undoOffer: null });

function play(state: StandardState, color: Color, uci: string, ply: number, now: number): Applied<StandardState> {
  if (ply !== state.moves.length) throw new CommandRejected('stale', /*i18n*/ 'The position changed before your move arrived');
  if (turnOf(state) !== color) throw new CommandRejected('not_your_turn', /*i18n*/ "It's not your turn");
  const next = board.play(state, uci, now, (_move, outcome) => ({
    drawOffer: drawAfterMove(state.drawOffer, color, outcome !== null),
    ...UNDO_CLEARED,
  }));
  return { state: next, turnEndedFor: [color] };
}

function playerInfo(seats: SeatAssignment[], color: Color): PlayerInfo {
  const user = seats.find((s) => s.seatId === color)?.user;
  return user ? { kind: 'user', user } : { kind: 'external', name: 'Empty seat' };
}

/**
 * Classic 1v1 chess with chess.js rules. Clocks start once both sides have made their first move;
 * a flag loses unless the opponent has no mating material, which draws.
 */
export const standardMode: Mode<StandardConfig, StandardState, StandardCommand, StandardView> = {
  id: 'standard',
  configSchema: standardConfigSchema,
  commandSchema: standardCommandSchema,

  seats: () => SEATS,
  minOccupied: () => 2,
  clocks: (config) => boardClocks(config.timeControl),

  placePlayers(config, _count, ctx) {
    const first = config.color === 'random' ? (ctx.random() < 0.5 ? 'white' : 'black') : config.color;
    return [first, otherSide(first)];
  },

  init: (config, _occupied, ctx) => ({
    initialFen: START_FEN,
    moves: [],
    sans: [],
    moveTimes: [],
    turnStartedAt: ctx.now,
    drawOffer: null,
    drawOffers: 0,
    undoOffer: null,
    undoOffers: 0,
    undoDeclined: null,
    takebacks: !ctx.tournament && !ratedClock(config),
    takebacksTaken: { white: 0, black: 0 },
    outcome: null,
  }),

  // Every command checks its own precondition (moves carry their ply, draw answers their offer),
  // so an unrelated change never invalidates a command in flight.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const color = colorOf(actor);
    if (!color) throw new CommandRejected('not_your_turn', /*i18n*/ "You're not playing in this game");
    switch (command.type) {
      case 'move':
        return play(state, color, command.uci, command.ply, ctx.now);
      case 'resign':
        return { state: end(state, winFor(otherSide(color)), 'resign') };
      case 'abort':
        if (state.moves.length >= CLOCK_START_PLY)
          throw new CommandRejected('conflict', /*i18n*/ 'Too late to abort. You can resign instead.');
        return { state: end(state, null, 'aborted') };
      case 'draw': {
        const next = drawAfter(state, color, command, /*i18n*/ 'You already offered a draw');
        return { state: next === 'agreed' ? end(state, '1/2-1/2', 'agreement') : board.derive(state, next) };
      }
      case 'undo': {
        const next = undoAfter(state, color, command);
        if (!('accepted' in next)) return { state: board.derive(state, next) };
        // Clocks keep their times; the side to move after the takeback simply starts ticking.
        const asker = otherSide(color);
        const taken = { white: 0, black: 0, ...state.takebacksTaken };
        taken[asker]++;
        return {
          state: board.takeBack(state, next.accepted, ctx.now, { drawOffer: null, ...UNDO_CLEARED, takebacksTaken: taken }),
        };
      }
    }
  },

  runningClocks: runningBoardClock,

  // Friendly games: the winner of a flag may let the game go on, and players may give time.
  keepPlaying: { opponentClock: (seatId) => (seatId === 'white' ? 'black' : seatId === 'black' ? 'white' : null) },

  onFlag(state, clock) {
    const { result, termination } = board.flagOutcome(state, clock === 'black' ? 'black' : 'white');
    return { state: end(state, result, termination) };
  },

  onAbandon(state, seatId) {
    if (state.moves.length < CLOCK_START_PLY) return { state: end(state, null, 'aborted') };
    return { state: end(state, winFor(seatId === 'white' ? 'black' : 'white'), 'abandoned') };
  },

  onResume: (state, pausedMs) => ({ ...state, turnStartedAt: state.turnStartedAt + pausedMs }),

  onAdjudicate(state, result) {
    const { result: gameResult, termination } = outcomeOf(result);
    return end(state, gameResult, termination);
  },

  result: (state) => boardResult(state.outcome),

  view(state, viewer) {
    const chess = board.boardOf(state);
    const you = viewer ? colorOf(viewer) : null;
    const basics = boardBasics(state, chess);
    return {
      ...basics,
      moves: state.moves.map((uci, i) => ({ uci, san: state.sans[i] ?? uci })),
      drawOffer: state.drawOffer?.by ?? null,
      drawOfferId: state.drawOffer?.id ?? null,
      undoOffer: state.undoOffer?.by ?? null,
      undoOfferId: state.undoOffer?.id ?? null,
      canUndo: you !== null && canAskUndo(state, you),
      canAbort: !state.outcome && state.moves.length < CLOCK_START_PLY,
      you,
      legalMoves: you === basics.turn && !state.outcome ? chess.moves({ verbose: true }).map(moveToUci) : [],
    };
  },

  records: (state, ctx) => {
    const taken = state.takebacksTaken ?? { white: 0, black: 0 };
    return boardRecord('standard', state, ctx, {
      white: playerInfo(ctx.seats, 'white'),
      black: playerInfo(ctx.seats, 'black'),
      timeControl: ctx.config.timeControl,
    }).map((record) => ({
      ...record,
      // Live games have no hints; the estimated rating reads the takebacks.
      meta: { assists: { white: { hints: 0, takebacks: taken.white }, black: { hints: 0, takebacks: taken.black } } },
    }));
  },
};
