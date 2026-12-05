import { fourPlayer as fp } from '@rok/rules';
import {
  FOUR_ARMIES,
  type FourArmy,
  type FourPlayerCommand,
  type FourPlayerConfig,
  type FourPlayerView,
  type FourReplayAction,
  type FourReplayMove,
  type FourReplayStart,
  fourPlayerCommandSchema,
  fourPlayerConfigSchema,
  type GameReplay,
  type GameResult,
  type GameSeat,
  type PlayerInfo,
  type ReplayMove,
  TERMINATIONS,
  type Termination,
} from '@rok/shared';
import {
  type Actor,
  type Applied,
  CommandRejected,
  type Mode,
  type ModeContext,
  type RecordContext,
  type SeatAssignment,
  type SeatSpec,
  type SessionGameRecord,
} from '../../sessions/types';

/** A step of the timeline with when it happened, in game time (server downtime left out). */
export interface FourLoggedStep extends fp.FourStep {
  at: number;
}

/**
 * The whole game; plain JSON. `steps` is the timeline kept for the replay (absent in games started before
 * replays existed), `pausedMs` the server downtime so far, which the timeline leaves out like the clocks do.
 */
export type FourPlayerState = fp.FourGame & { steps?: FourLoggedStep[]; pausedMs?: number };

const LABELS: Record<FourArmy, string> = { red: /*i18n*/ 'Red', blue: /*i18n*/ 'Blue', yellow: /*i18n*/ 'Yellow', green: /*i18n*/ 'Green' };
const TEAM_NAMES = { 'red-yellow': 'Red + Yellow', 'blue-green': 'Blue + Green' } as const;
/** Latest events sent to viewers: enough for the scoreboard feed. */
const EVENTS_IN_VIEW = 20;
const REPLAY_VERSION = 1;

function armyOf(actor: Actor): FourArmy | null {
  return FOUR_ARMIES.find((army) => actor.seatIds.includes(army)) ?? null;
}

function asArmy(seatId: string): FourArmy {
  const army = FOUR_ARMIES.find((a) => a === seatId);
  if (!army) throw new Error(`Unknown seat ${seatId}`);
  return army;
}

/**
 * Runs one step of the game and adds it to the timeline with the random numbers walking kings drew,
 * so the replay plays out the same. Nothing is logged when the step changed nothing.
 */
function step(
  state: FourPlayerState,
  army: FourArmy,
  action: FourReplayAction,
  ctx: ModeContext,
  run: (random: () => number) => fp.FourGame,
): FourPlayerState {
  const recorder = fp.recordingRandom(ctx.random);
  const game = run(recorder.random);
  if (game === state) return state;
  const steps = state.steps && [...state.steps, { army, action, rolls: recorder.rolls, at: ctx.now - (state.pausedMs ?? 0) }];
  return { ...game, steps, pausedMs: state.pausedMs };
}

function move(state: FourPlayerState, army: FourArmy, uci: string, ply: number, ctx: ModeContext): Applied<FourPlayerState> {
  if (ply !== state.ply) throw new CommandRejected('stale', /*i18n*/ 'The board changed before your move arrived');
  if (state.turn !== army) throw new CommandRejected('not_your_turn', /*i18n*/ "It's not your turn");
  const legal = fp.findMove(state, uci);
  if (!legal) throw new CommandRejected('illegal', /*i18n*/ "That move isn't allowed");
  return { state: step(state, army, { type: 'move', uci }, ctx, (random) => fp.play(state, legal, random)), turnEndedFor: [army] };
}

function leave(state: FourPlayerState, army: FourArmy, reason: 'resigned' | 'timeout' | 'abandoned', ctx: ModeContext): FourPlayerState {
  return step(state, army, { type: 'resign', reason }, ctx, (random) => fp.resign(state, army, reason, random));
}

function playerOf(seats: SeatAssignment[], army: FourArmy): PlayerInfo {
  const user = seats.find((s) => s.seatId === army)?.user;
  return user ? { kind: 'user', user } : { kind: 'team', name: LABELS[army], members: [] };
}

function teamPlayer(seats: SeatAssignment[], team: keyof typeof TEAM_NAMES): PlayerInfo {
  const members = FOUR_ARMIES.filter((a) => fp.teamOf(a) === team).flatMap((a) => seats.find((s) => s.seatId === a)?.user ?? []);
  return { kind: 'team', name: TEAM_NAMES[team], members };
}

const isTermination = (reason: string): reason is Termination => (TERMINATIONS as readonly string[]).includes(reason);

/**
 * The stored game: every seated army with its player, and the timeline for the replay. White and black hold
 * the two teams in Teams; in free-for-all the winner and the best of the rest, as the history list shows two sides.
 */
function gameRecord(state: FourPlayerState, ctx: RecordContext<FourPlayerConfig>): SessionGameRecord[] {
  const { result } = ctx;
  if (result.kind === 'aborted') return [];
  const playing = FOUR_ARMIES.filter((a) => state.players[a].reason !== 'empty');
  const seats: GameSeat[] = playing.map((army) => ({
    seat: army,
    team: state.variant === 'teams' ? fp.teamOf(army) : army,
    player: playerOf(ctx.seats, army),
  }));
  let white: PlayerInfo;
  let black: PlayerInfo;
  let gameResult: GameResult;
  if (state.variant === 'teams') {
    white = teamPlayer(ctx.seats, 'red-yellow');
    black = teamPlayer(ctx.seats, 'blue-green');
    gameResult = result.kind === 'draw' ? '1/2-1/2' : result.winners.includes('red-yellow') ? '1-0' : '0-1';
  } else {
    const ranked = [...playing].sort(
      (a, b) =>
        Number(result.winners.includes(b)) - Number(result.winners.includes(a)) || state.players[b].points - state.players[a].points,
    );
    white = playerOf(ctx.seats, ranked[0]!);
    black = playerOf(ctx.seats, ranked[1]!);
    gameResult = result.kind === 'draw' ? '1/2-1/2' : '1-0';
  }
  const startedAt = ctx.startedAt;
  const replay: GameReplay<FourReplayStart, FourReplayMove> | null = state.steps
    ? {
        version: REPLAY_VERSION,
        start: {
          variant: state.variant,
          empty: FOUR_ARMIES.filter((a) => state.players[a].reason === 'empty'),
          timeControl: ctx.config.timeControl,
        },
        moves: state.steps.map(
          (s): ReplayMove<FourReplayMove> => ({
            by: s.army,
            move: { action: s.action, rolls: s.rolls },
            at: Math.max(0, s.at - startedAt),
          }),
        ),
      }
    : null;
  return [
    {
      mode: 'fourplayer',
      origin: 'live',
      white,
      black,
      timeControl: ctx.config.timeControl,
      initialFen: '',
      moves: [],
      moveTimes: null,
      result: gameResult,
      termination: isTermination(result.reason) ? result.reason : 'unknown',
      source: null,
      sessionId: ctx.sessionId,
      guildId: ctx.guildId,
      createdAt: ctx.startedAt,
      endedAt: ctx.endedAt,
      meta: { seats, winners: result.kind === 'win' ? result.winners : [], reason: result.reason },
      replay,
    },
  ];
}

/**
 * 4 Player Chess (chess.com rules, see packages/rules/src/fourplayer). Seats are the four armies.
 * FFA: three or four players; with three (1v1v1) the empty seat's corner starts without pieces and is skipped.
 * A flag or a resign turns your army grey. Teams: four players, Red+Yellow against Blue+Green; a flag or a
 * resign loses for your team.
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

  init: (config, occupied) => ({
    ...fp.newGame(
      config.variant,
      FOUR_ARMIES.filter((army) => !occupied.includes(army)),
    ),
    steps: [],
  }),

  // Moves carry their ply; resign and claim check their own preconditions.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const army = armyOf(actor);
    if (!army) throw new CommandRejected('not_your_turn', /*i18n*/ "You're not playing in this game");
    if (state.outcome) throw new CommandRejected('conflict', /*i18n*/ 'The game is already over');
    switch (command.type) {
      case 'move':
        return move(state, army, command.uci, command.ply, ctx);
      case 'resign':
        if (state.players[army].status !== 'active') throw new CommandRejected('conflict', /*i18n*/ "You're already out of this game");
        return { state: leave(state, army, 'resigned', ctx) };
      case 'claim':
        if (!fp.canClaim(state, army)) throw new CommandRejected('conflict', /*i18n*/ 'You can claim the win once nobody can catch you');
        return { state: step(state, army, { type: 'claim' }, ctx, (random) => fp.claim(state, army, random)) };
    }
  },

  runningClocks: (state) => (state.outcome ? [] : [state.turn]),

  onFlag: (state, clock, ctx) => ({ state: leave(state, asArmy(clock), 'timeout', ctx) }),

  onAbandon: (state, seatId, ctx) => ({ state: leave(state, asArmy(seatId), 'abandoned', ctx) }),

  onResume: (state, pausedMs) => ({ ...state, pausedMs: (state.pausedMs ?? 0) + pausedMs }),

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
      outcome: state.outcome && { ...state.outcome, loser: state.outcome.loser ?? null },
    };
  },

  records: gameRecord,
};
