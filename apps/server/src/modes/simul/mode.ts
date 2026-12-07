import { moveToUci, otherSide, START_FEN } from '@rok/rules';
import {
  type Color,
  type GameResult,
  type PlayerInfo,
  type SessionResult,
  SIMUL_BOARD_SEATS,
  SIMUL_FRIENDS_TEAM,
  SIMUL_HOST_SEAT,
  SIMUL_HOST_TEAM,
  SIMUL_HOST_TIME_FACTOR,
  SIMUL_MIN_BOARDS,
  type SimulBoardView,
  type SimulCommand,
  type SimulConfig,
  type SimulView,
  simulCommandSchema,
  simulConfigSchema,
  simulScore,
  type Termination,
  type TimeControl,
} from '@rok/shared';
import { type Actor, type BoardRecordContext, CommandRejected, type Mode, type SeatAssignment, type SeatSpec } from '../../sessions/types';
import {
  type BoardGame,
  boardBasics,
  boardRecord,
  boardResult,
  CLOCK_START_PLY,
  createBoards,
  type DrawState,
  drawAfter,
  drawAfterMove,
  outcomeOf,
  turnOf,
  winFor,
} from '../board';

/** One friend's game against the host. */
export interface SimulBoard extends BoardGame, DrawState {
  /** The friend's seat; also the board's id in commands. */
  seat: string;
  hostColor: Color;
  /** The board's stored game, once it is over and stored (absent in states from before boards kept it). */
  gameId?: string;
}

export interface SimulState {
  /** In seat order; the index is the board's `sessionBoard` in history. */
  boards: SimulBoard[];
}

/** The host's clock on board `b3` is `h3`; the friend's clock is the seat id itself. */
export const hostClockOf = (seat: string) => `h${seat.slice(1)}`;

const SEATS: SeatSpec[] = [
  { id: SIMUL_HOST_SEAT, team: SIMUL_HOST_TEAM, role: 'host', label: /*i18n*/ 'Host', clock: hostClockOf(SIMUL_BOARD_SEATS[0]!) },
  ...SIMUL_BOARD_SEATS.map((seat, i) => ({
    id: seat,
    team: SIMUL_FRIENDS_TEAM,
    role: 'friend',
    label: /*i18n*/ 'Board {n}',
    labelValues: { n: i + 1 },
    clock: seat,
  })),
];

const chess = createBoards<SimulBoard>();

const clockOf = (b: SimulBoard, color: Color) => (color === b.hostColor ? hostClockOf(b.seat) : b.seat);

/** Which board a clock key belongs to, and whose clock it is. */
function clockOwner(key: string): { seat: string; host: boolean } {
  return key.startsWith('h') ? { seat: `b${key.slice(1)}`, host: true } : { seat: key, host: false };
}

const endBoard = (b: SimulBoard, result: GameResult | null, termination: Termination) =>
  chess.end(b, result, termination, { drawOffer: null });

function replace(state: SimulState, next: SimulBoard): SimulState {
  return { boards: state.boards.map((b) => (b.seat === next.seat ? next : b)) };
}

/** Ends every board still on with what `decide` says. */
function endLive(state: SimulState, decide: (b: SimulBoard) => [GameResult | null, Termination]): SimulState {
  return { boards: state.boards.map((b) => (b.outcome ? b : endBoard(b, ...decide(b)))) };
}

/** Aborted if both sides haven't moved yet on that board, else `otherwise`. */
const abortOr = (b: SimulBoard, otherwise: [GameResult | null, Termination]): [GameResult | null, Termination] =>
  b.moves.length < CLOCK_START_PLY ? [null, 'aborted'] : otherwise;

function liveBoard(state: SimulState, seat: string): SimulBoard {
  const b = state.boards.find((x) => x.seat === seat);
  if (!b) throw new CommandRejected('illegal', /*i18n*/ "That board isn't in this simul");
  if (b.outcome) throw new CommandRejected('conflict', /*i18n*/ 'This board is over');
  return b;
}

/** The color the actor plays on `seat`'s board, or a rejection for anyone else. */
function colorOn(actor: Actor, b: SimulBoard): Color {
  if (actor.seatIds.includes(SIMUL_HOST_SEAT)) return b.hostColor;
  if (actor.seatIds.includes(b.seat)) return otherSide(b.hostColor);
  throw new CommandRejected('not_your_turn', /*i18n*/ "You're not playing on that board");
}

function playerInfo(seats: SeatAssignment[], seatId: string): PlayerInfo {
  const user = seats.find((s) => s.seatId === seatId)?.user;
  return user ? { kind: 'user', user } : { kind: 'external', name: 'Empty seat' };
}

function boardView(b: SimulBoard, index: number, viewerColor: Color | null): SimulBoardView {
  const board = chess.boardOf(b);
  const basics = boardBasics(b, board);
  return {
    ...basics,
    seat: b.seat,
    number: index + 1,
    hostColor: b.hostColor,
    hostClock: hostClockOf(b.seat),
    friendClock: b.seat,
    moves: b.moves.map((uci, i) => ({ uci, san: b.sans[i] ?? uci })),
    drawOffer: b.drawOffer?.by ?? null,
    drawOfferId: b.drawOffer?.id ?? null,
    canAbort: !b.outcome && b.moves.length < CLOCK_START_PLY,
    gameId: b.gameId,
    legalMoves: viewerColor === basics.turn && !b.outcome ? board.moves({ verbose: true }).map(moveToUci) : [],
  };
}

/** A finished board as its own game (none for a called-off board); the board's own outcome is the authority. */
function boardGame(b: SimulBoard, index: number, ctx: BoardRecordContext<SimulConfig>) {
  const result = boardResult(b.outcome);
  if (!result) return [];
  const host = playerInfo(ctx.seats, SIMUL_HOST_SEAT);
  const friend = playerInfo(ctx.seats, b.seat);
  return boardRecord(
    'simul',
    b,
    { ...ctx, result },
    {
      white: b.hostColor === 'white' ? host : friend,
      black: b.hostColor === 'white' ? friend : host,
      timeControl: ctx.config.timeControl,
    },
  ).map((record) => ({ ...record, sessionBoard: index }));
}

/**
 * One host against 2 to 6 friends: a standard board per friend, all in one session. Each board ends
 * on its own and the session ends with the last one. Per-board clocks: the host's clock on a board
 * only runs while it's the host's move there, and starts with twice the base time.
 */
export const simulMode: Mode<SimulConfig, SimulState, SimulCommand, SimulView> = {
  id: 'simul',
  configSchema: simulConfigSchema,
  commandSchema: simulCommandSchema,

  seats: () => SEATS,
  minOccupied: () => 1 + SIMUL_MIN_BOARDS,

  startProblem(_config, occupied) {
    if (!occupied.includes(SIMUL_HOST_SEAT)) return { text: /*i18n*/ 'Someone has to sit in the host seat' };
    if (occupied.filter((s) => s !== SIMUL_HOST_SEAT).length < SIMUL_MIN_BOARDS)
      return { text: /*i18n*/ 'A simul needs at least {n} friends', values: { n: SIMUL_MIN_BOARDS } };
    return null;
  },

  clocks(config) {
    const tc = config.timeControl;
    if (!tc) return null;
    const host: TimeControl = { initialMs: tc.initialMs * SIMUL_HOST_TIME_FACTOR, incrementMs: tc.incrementMs };
    return Object.fromEntries(SIMUL_BOARD_SEATS.flatMap((seat) => [[hostClockOf(seat), host] as const, [seat, tc] as const]));
  },

  // Same table again: the host stays the host and every friend keeps their board.
  rematchSeats: (_config, previous) => previous,

  init: (config, occupied, ctx) => ({
    boards: SIMUL_BOARD_SEATS.filter((seat) => occupied.includes(seat)).map((seat, i) => ({
      seat,
      hostColor: config.colors === 'alternate' && i % 2 === 1 ? 'black' : 'white',
      initialFen: START_FEN,
      moves: [],
      sans: [],
      moveTimes: [],
      turnStartedAt: ctx.now,
      drawOffer: null,
      drawOffers: 0,
      outcome: null,
    })),
  }),

  // Moves carry their board's ply and draw answers their offer id, so moves on other boards never
  // make a command stale.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const b = liveBoard(state, command.board);
    const color = colorOn(actor, b);
    switch (command.type) {
      case 'move': {
        if (command.ply !== b.moves.length) throw new CommandRejected('stale', /*i18n*/ 'The position changed before your move arrived');
        if (turnOf(b) !== color) throw new CommandRejected('not_your_turn', /*i18n*/ "It's not your turn on that board");
        const next = chess.play(b, command.uci, ctx.now, (_move, outcome) => ({
          drawOffer: drawAfterMove(b.drawOffer, color, outcome !== null),
        }));
        return { state: replace(state, next), turnEndedFor: [clockOf(b, color)] };
      }
      case 'resign':
        return { state: replace(state, endBoard(b, winFor(otherSide(color)), 'resign')) };
      case 'abort':
        if (b.moves.length >= CLOCK_START_PLY) throw new CommandRejected('conflict', /*i18n*/ 'Too late to abort. You can resign instead.');
        return { state: replace(state, endBoard(b, null, 'aborted')) };
      case 'draw': {
        const next = drawAfter(b, color, command, /*i18n*/ 'You already offered a draw');
        return { state: replace(state, next === 'agreed' ? endBoard(b, '1/2-1/2', 'agreement') : chess.derive(b, next)) };
      }
    }
  },

  /** On each live board, the side to move's clock, once both sides have moved there. */
  runningClocks: (state) => state.boards.flatMap((b) => (b.outcome || b.moves.length < CLOCK_START_PLY ? [] : [clockOf(b, turnOf(b))])),

  onFlag(state, clock) {
    const { seat, host } = clockOwner(clock);
    const b = state.boards.find((x) => x.seat === seat);
    if (!b || b.outcome) return { state };
    const { result, termination } = chess.flagOutcome(b, host ? b.hostColor : otherSide(b.hostColor));
    return { state: replace(state, endBoard(b, result, termination)) };
  },

  // Flags on different boards are separate games: each board ends on its own.
  onSimultaneousFlags(state, clocks, ctx) {
    let next = state;
    for (const clock of clocks) next = simulMode.onFlag(next, clock, ctx).state;
    return { state: next };
  },

  onAbandon(state, seatId) {
    if (seatId === SIMUL_HOST_SEAT) return { state: endLive(state, (b) => abortOr(b, [winFor(otherSide(b.hostColor)), 'abandoned'])) };
    const b = state.boards.find((x) => x.seat === seatId);
    if (!b || b.outcome) return { state };
    return { state: replace(state, endBoard(b, ...abortOr(b, [winFor(b.hostColor), 'abandoned']))) };
  },

  // Everybody left: boards still on never finished, so they don't count; finished boards keep their result.
  onIdle: (state) => ({ state: endLive(state, () => [null, 'aborted']) }),

  onResume: (state, pausedMs) => ({ boards: state.boards.map((b) => ({ ...b, turnStartedAt: b.turnStartedAt + pausedMs })) }),

  onAdjudicate(state, result) {
    const { termination } = outcomeOf(result);
    return endLive(state, (b) => {
      if (result.kind === 'aborted') return [null, 'aborted'];
      if (result.kind === 'draw') return ['1/2-1/2', termination];
      return [winFor(result.winners.includes(SIMUL_HOST_TEAM) ? b.hostColor : otherSide(b.hostColor)), termination];
    });
  },

  /** Over once every board is: the team with more points wins; the reason is the score, rendered by each viewer. */
  result(state): SessionResult | null {
    if (state.boards.some((b) => !b.outcome)) return null;
    if (state.boards.every((b) => b.outcome?.result === null)) return { kind: 'aborted', winners: [], reason: 'aborted' };
    const score = simulScore(state.boards);
    const values = { host: score.host, friends: score.friends };
    if (score.host === score.friends) return { kind: 'draw', winners: [], reason: 'simul-score', values };
    return { kind: 'win', winners: [score.host > score.friends ? SIMUL_HOST_TEAM : SIMUL_FRIENDS_TEAM], reason: 'simul-score', values };
  },

  view(state, viewer) {
    const host = viewer?.seatIds.includes(SIMUL_HOST_SEAT) ?? false;
    const yourBoard = viewer?.seatIds.find((s) => state.boards.some((b) => b.seat === s)) ?? null;
    return {
      boards: state.boards.map((b, i) => boardView(b, i, host ? b.hostColor : yourBoard === b.seat ? otherSide(b.hostColor) : null)),
      role: host ? 'host' : yourBoard ? 'friend' : null,
      yourBoard,
      score: simulScore(state.boards),
    };
  },

  /** Each board goes to history as soon as it ends, so a friend can review theirs while the others play on. */
  boardGames: {
    pending: (state, ctx) => state.boards.flatMap((b, i) => (b.gameId ? [] : boardGame(b, i, ctx))),
    stored: (state, gameIds) => ({
      boards: state.boards.map((b, i) => {
        const gameId = gameIds.get(i);
        return gameId && gameId !== b.gameId ? { ...b, gameId } : b;
      }),
    }),
  },
  records: (state, ctx) => state.boards.flatMap((b, i) => boardGame(b, i, ctx)),
};
