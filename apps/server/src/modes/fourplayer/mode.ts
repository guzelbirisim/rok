import { fourPlayer as fp } from '@chessdc/rules';
import {
  FOUR_ARMIES,
  type FourArmy,
  type FourPlayerCommand,
  type FourPlayerConfig,
  type FourPlayerView,
  fourPlayerCommandSchema,
  fourPlayerConfigSchema,
} from '@chessdc/shared';
import { type Actor, type Applied, CommandRejected, type Mode, type SeatSpec } from '../../sessions/types';

/** The whole game; plain JSON. No replay record: stored games are standard chess only. */
export type FourPlayerState = fp.FourGame;

const LABELS: Record<FourArmy, string> = { red: 'Red', blue: 'Blue', yellow: 'Yellow', green: 'Green' };
/** Latest events sent to viewers: enough for the scoreboard feed. */
const EVENTS_IN_VIEW = 20;

function armyOf(actor: Actor): FourArmy | null {
  return FOUR_ARMIES.find((army) => actor.seatIds.includes(army)) ?? null;
}

function asArmy(seatId: string): FourArmy {
  const army = FOUR_ARMIES.find((a) => a === seatId);
  if (!army) throw new Error(`Unknown seat ${seatId}`);
  return army;
}

function move(state: FourPlayerState, army: FourArmy, uci: string, ply: number, random: () => number): Applied<FourPlayerState> {
  if (ply !== state.ply) throw new CommandRejected('stale', 'The board changed before your move arrived');
  if (state.turn !== army) throw new CommandRejected('not_your_turn', "It's not your turn");
  const legal = fp.findMove(state, uci);
  if (!legal) throw new CommandRejected('illegal', "That move isn't allowed");
  return { state: fp.play(state, legal, random), turnEndedFor: [army] };
}

/**
 * 4 Player Chess (chess.com rules, see packages/rules/src/fourplayer). Seats are the four armies.
 * FFA: three or four players, an empty seat is a frozen grey army; a flag or a resign turns your army grey.
 * Teams: four players, Red+Yellow against Blue+Green; a flag or a resign loses for your team.
 */
export const fourPlayerMode: Mode<FourPlayerConfig, FourPlayerState, FourPlayerCommand, FourPlayerView> = {
  id: 'fourplayer',
  configSchema: fourPlayerConfigSchema,
  commandSchema: fourPlayerCommandSchema,

  seats: (config): SeatSpec[] =>
    FOUR_ARMIES.map((army) => ({
      id: army,
      team: config.variant === 'teams' ? fp.teamOf(army) : army,
      role: 'player',
      label: LABELS[army],
      clock: army,
    })),
  minOccupied: (config) => (config.variant === 'teams' ? 4 : 3),
  clocks: (config) => {
    const tc = config.timeControl;
    return tc ? { red: tc, blue: tc, yellow: tc, green: tc } : null;
  },

  init: (config, occupied) =>
    fp.newGame(
      config.variant,
      FOUR_ARMIES.filter((army) => !occupied.includes(army)),
    ),

  // Moves carry their ply; resign and claim check their own preconditions.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const army = armyOf(actor);
    if (!army) throw new CommandRejected('not_your_turn', "You're not playing in this game");
    if (state.outcome) throw new CommandRejected('conflict', 'The game is already over');
    switch (command.type) {
      case 'move':
        return move(state, army, command.uci, command.ply, ctx.random);
      case 'resign':
        if (state.players[army].status !== 'active') throw new CommandRejected('conflict', "You're already out of this game");
        return { state: fp.resign(state, army, 'resigned', ctx.random) };
      case 'claim':
        if (!fp.canClaim(state, army)) throw new CommandRejected('conflict', 'You can claim the win once nobody can catch you');
        return { state: fp.claim(state, army, ctx.random) };
    }
  },

  runningClocks: (state) => (state.outcome ? [] : [state.turn]),

  onFlag: (state, clock, ctx) => ({ state: fp.resign(state, asArmy(clock), 'timeout', ctx.random) }),

  onAbandon: (state, seatId, ctx) => ({ state: fp.resign(state, asArmy(seatId), 'abandoned', ctx.random) }),

  result(state) {
    const outcome = state.outcome;
    if (!outcome) return null;
    if (outcome.draw) return { kind: 'draw', winners: [], reason: outcome.reason };
    const winners = state.variant === 'teams' ? [...new Set(outcome.winners.map(fp.teamOf))] : outcome.winners;
    return { kind: 'win', winners, reason: outcome.reason };
  },

  view(state, viewer) {
    const you = viewer ? armyOf(viewer) : null;
    const position = fp.positionOf(state);
    const pieces: FourPlayerView['pieces'] = [];
    state.board.forEach((piece, square) => {
      if (piece)
        pieces.push({ square: fp.squareName(square), army: piece.army, type: piece.type, live: fp.isLive(position.status, piece) });
    });
    const player = (army: FourArmy) => ({ ...state.players[army], inCheck: fp.isInCheck(state, army) });
    return {
      variant: state.variant,
      pieces,
      turn: state.outcome ? null : state.turn,
      ply: state.ply,
      players: { red: player('red'), blue: player('blue'), yellow: player('yellow'), green: player('green') },
      lastMove: state.lastMove
        ? { army: state.lastMove.army, from: fp.squareName(state.lastMove.from), to: fp.squareName(state.lastMove.to) }
        : null,
      you,
      legalMoves: you && you === state.turn ? fp.movesToPlay(state).map(fp.moveUci) : [],
      canClaim: you ? fp.canClaim(state, you) : false,
      events: state.events.slice(-EVENTS_IN_VIEW),
      outcome: state.outcome,
    };
  },
};
