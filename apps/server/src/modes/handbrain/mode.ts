import { moveToUci, otherSide, START_FEN } from '@rok/rules';
import {
  type Color,
  HAND_BRAIN_PIECES,
  HAND_BRAIN_REPLAY_VERSION,
  type HandBrainCommand,
  type HandBrainConfig,
  type HandBrainPiece,
  type HandBrainReplayMove,
  type HandBrainRole,
  type HandBrainView,
  handBrainCommandSchema,
  handBrainConfigSchema,
  type PlayerInfo,
  type PublicUser,
  type ReplayMove,
} from '@rok/shared';
import type { Chess, Square } from 'chess.js';
import { type Actor, type Applied, CommandRejected, type Mode, type SeatAssignment, type SeatSpec } from '../../sessions/types';
import {
  type BoardGame,
  boardBasics,
  boardClocks,
  boardRecord,
  boardResult,
  CLOCK_START_PLY,
  createBoards,
  type DrawState,
  drawAfter,
  drawAfterMove,
  outcomeOf,
  runningBoardClock,
  turnOf,
  winFor,
} from '../board';

export interface HandBrainState extends BoardGame, DrawState {
  /** The type the brain called for each move, parallel to `moves`. */
  pieces: HandBrainPiece[];
  /** The side to move's called piece type; null while their brain is choosing. */
  pick: HandBrainPiece | null;
  /** A piece the waiting team's brain called ahead; it becomes their pick once the other team moves. */
  prePick?: { color: Color; piece: HandBrainPiece } | null;
  /** Calls and moves in order, for the stored replay; `at` is the server time. Absent in games started before replays. */
  log?: ReplayMove<HandBrainReplayMove>[];
}

// Whole sentences per piece, so each language words them its own way.
const ALREADY_PICKED: Record<HandBrainPiece, string> = {
  p: /*i18n*/ 'You already picked the pawn',
  n: /*i18n*/ 'You already picked the knight',
  b: /*i18n*/ 'You already picked the bishop',
  r: /*i18n*/ 'You already picked the rook',
  q: /*i18n*/ 'You already picked the queen',
  k: /*i18n*/ 'You already picked the king',
};
const CANT_MOVE: Record<HandBrainPiece, string> = {
  p: /*i18n*/ 'No pawn can move right now',
  n: /*i18n*/ 'No knight can move right now',
  b: /*i18n*/ 'No bishop can move right now',
  r: /*i18n*/ 'No rook can move right now',
  q: /*i18n*/ 'No queen can move right now',
  k: /*i18n*/ 'No king can move right now',
};
const MOVE_CALLED: Record<HandBrainPiece, string> = {
  p: /*i18n*/ 'Your brain said pawn. Move a pawn.',
  n: /*i18n*/ 'Your brain said knight. Move a knight.',
  b: /*i18n*/ 'Your brain said bishop. Move a bishop.',
  r: /*i18n*/ 'Your brain said rook. Move a rook.',
  q: /*i18n*/ 'Your brain said queen. Move a queen.',
  k: /*i18n*/ 'Your brain said king. Move the king.',
};

const LABELS: Record<`${Color}-${HandBrainRole}`, string> = {
  'white-brain': /*i18n*/ 'White brain',
  'white-hand': /*i18n*/ 'White hand',
  'black-brain': /*i18n*/ 'Black brain',
  'black-hand': /*i18n*/ 'Black hand',
};

const seatId = (color: Color, role: HandBrainRole) => `${color}-${role}`;

/** Every seat's team color and role, in seat order. */
const PLACES = (['white', 'black'] as const).flatMap((color) => (['brain', 'hand'] as const).map((role) => ({ color, role })));

const SEATS: SeatSpec[] = PLACES.map(({ color, role }) => ({
  id: seatId(color, role),
  team: color,
  role,
  label: LABELS[`${color}-${role}`],
  clock: color,
}));

const board = createBoards<HandBrainState>();

function roleOf(actor: Actor): { color: Color; role: HandBrainRole } | null {
  return PLACES.find((p) => actor.seatIds.includes(seatId(p.color, p.role))) ?? null;
}

function sitsAs(actor: Actor, color: Color, role: HandBrainRole): boolean {
  return actor.seatIds.includes(seatId(color, role));
}

/** Plays alone for `color` (2v1): sits as its brain and its hand. */
const solo = (actor: Actor, color: Color) => sitsAs(actor, color, 'brain') && sitsAs(actor, color, 'hand');

const end = (state: HandBrainState, result: Parameters<typeof board.end>[1], termination: Parameters<typeof board.end>[2]) =>
  board.end(state, result, termination, { pick: null, prePick: null, drawOffer: null });

/** Piece types of the side to move that have at least one legal move. */
function pickable(chess: Chess): HandBrainPiece[] {
  const types = new Set(chess.moves({ verbose: true }).map((m) => m.piece));
  return HAND_BRAIN_PIECES.filter((p) => types.has(p));
}

function assertTurn(state: HandBrainState, actor: Actor, role: HandBrainRole, ply: number): Color {
  if (ply !== state.moves.length) throw new CommandRejected('stale', /*i18n*/ 'The position changed before that arrived');
  const turn = turnOf(state);
  if (sitsAs(actor, turn, role)) return turn;
  if (sitsAs(actor, turn, role === 'brain' ? 'hand' : 'brain')) {
    throw new CommandRejected(
      'not_your_turn',
      role === 'brain' ? /*i18n*/ 'Only your brain picks the piece' : /*i18n*/ 'Only your hand moves the pieces',
    );
  }
  throw new CommandRejected('not_your_turn', /*i18n*/ "It's not your team's turn");
}

function pick(state: HandBrainState, actor: Actor, piece: HandBrainPiece, ply: number, now: number): HandBrainState {
  const color = assertTurn(state, actor, 'brain', ply);
  if (state.pick) throw new CommandRejected('conflict', ALREADY_PICKED[state.pick]);
  if (!pickable(board.boardOf(state)).includes(piece)) throw new CommandRejected('illegal', CANT_MOVE[piece]);
  const called: ReplayMove<HandBrainReplayMove> = { by: seatId(color, 'brain'), at: now, move: { kind: 'pick', piece } };
  return board.derive(state, { pick: piece, log: [...(state.log ?? []), called] });
}

/** The brain of the team waiting for the other team's move calls (or takes back) a piece ahead. */
function prePick(state: HandBrainState, actor: Actor, piece: HandBrainPiece | null, ply: number): HandBrainState {
  if (ply !== state.moves.length) throw new CommandRejected('stale', /*i18n*/ 'The position changed before that arrived');
  const waiting = otherSide(turnOf(state));
  if (!sitsAs(actor, waiting, 'brain')) {
    throw new CommandRejected(
      'not_your_turn',
      sitsAs(actor, waiting, 'hand') ? /*i18n*/ 'Only your brain picks the piece' : /*i18n*/ "It's your team's turn",
    );
  }
  return board.derive(state, { prePick: piece && { color: waiting, piece } });
}

function play(state: HandBrainState, actor: Actor, uci: string, ply: number, now: number): Applied<HandBrainState> {
  const color = assertTurn(state, actor, 'hand', ply);
  const alone = solo(actor, color);
  const called = state.pick;
  if (!called && !alone) throw new CommandRejected('not_your_turn', /*i18n*/ 'Wait for your brain to pick a piece');
  const piece = board.boardOf(state).get(uci.slice(0, 2) as Square)?.type;
  if (called && piece && piece !== called) throw new CommandRejected('illegal', MOVE_CALLED[called]);
  const moved = board.play(state, uci, now, (move, outcome) => ({
    pieces: [...state.pieces, called ?? move.piece],
    pick: null,
    prePick: null,
    drawOffer: drawAfterMove(state.drawOffer, color, outcome !== null),
  }));
  const log: ReplayMove<HandBrainReplayMove>[] = [
    ...(state.log ?? []),
    {
      by: seatId(color, 'hand'),
      at: now,
      move: { kind: 'move', uci: moved.moves.at(-1) ?? uci, san: moved.sans.at(-1) ?? uci, piece: moved.pieces.at(-1) ?? 'p' },
    },
  ];
  // The other team's brain may have called ahead: it counts now if that piece can move.
  const ahead = state.prePick;
  const next = otherSide(color);
  if (!moved.outcome && ahead?.color === next && pickable(board.boardOf(moved)).includes(ahead.piece)) {
    log.push({ by: seatId(next, 'brain'), at: now, move: { kind: 'pick', piece: ahead.piece } });
    return { state: board.derive(moved, { pick: ahead.piece, log }), turnEndedFor: [color] };
  }
  return { state: board.derive(moved, { log }), turnEndedFor: [color] };
}

/** The team's players, each once (a 2v1 solo player sits as brain and hand). */
function members(seats: SeatAssignment[], color: Color): PublicUser[] {
  const users = new Map<string, PublicUser>();
  for (const role of ['brain', 'hand'] as const) {
    const user = seats.find((s) => s.seatId === seatId(color, role))?.user;
    if (user) users.set(user.id, user);
  }
  return [...users.values()];
}

function teamInfo(seats: SeatAssignment[], color: Color): PlayerInfo {
  const list = members(seats, color);
  return { kind: 'team', name: list.map((m) => m.name).join(' & ') || 'Empty team', members: list };
}

/**
 * Hand and brain: two teams of two. On each turn the team's brain names a piece type that can
 * move, then the team's hand moves a piece of that type (the call is final). Everything else,
 * clocks included, works like standard chess; each team shares one clock across both phases.
 * With three players (2v1) the one alone on a team sits as its brain and hand and plays normal chess.
 */
export const handBrainMode: Mode<HandBrainConfig, HandBrainState, HandBrainCommand, HandBrainView> = {
  id: 'handbrain',
  configSchema: handBrainConfigSchema,
  commandSchema: handBrainCommandSchema,

  seats: () => SEATS,
  minOccupied: () => 3,

  // 2v1: the player alone on a team takes its other seat too.
  fillSeats: (_config, seats) =>
    seats.map((s) => {
      if (s.user) return s;
      const team = s.seatId.split('-')[0];
      const mate = seats.find((o) => o.user && o.seatId.split('-')[0] === team);
      return mate ? { ...s, user: mate.user, ready: true } : s;
    }),

  clocks: (config) => boardClocks(config.timeControl),

  // Brains become hands and the teams swap colors: [wb, wh, bb, bh] -> [bh, bb, wh, wb].
  rematchSeats: (_config, previous) => [previous[3] ?? null, previous[2] ?? null, previous[1] ?? null, previous[0] ?? null],

  init: (_config, _occupied, ctx) => ({
    initialFen: START_FEN,
    moves: [],
    sans: [],
    pieces: [],
    moveTimes: [],
    turnStartedAt: ctx.now,
    pick: null,
    prePick: null,
    log: [],
    drawOffer: null,
    drawOffers: 0,
    outcome: null,
  }),

  // Picks and moves carry their ply and draw answers their offer; the rest is safe at any revision.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const you = roleOf(actor);
    if (!you) throw new CommandRejected('not_your_turn', /*i18n*/ "You're not playing in this game");
    switch (command.type) {
      case 'pick':
        return { state: pick(state, actor, command.piece, command.ply, ctx.now) };
      case 'prepick':
        return { state: prePick(state, actor, command.piece, command.ply) };
      case 'move':
        return play(state, actor, command.uci, command.ply, ctx.now);
      case 'resign':
        return { state: end(state, winFor(otherSide(you.color)), 'resign') };
      case 'abort':
        if (state.moves.length >= CLOCK_START_PLY)
          throw new CommandRejected('conflict', /*i18n*/ 'Too late to abort. You can resign instead.');
        return { state: end(state, null, 'aborted') };
      case 'draw': {
        const next = drawAfter(state, you.color, command, /*i18n*/ 'Your team already offered a draw');
        return { state: next === 'agreed' ? end(state, '1/2-1/2', 'agreement') : board.derive(state, next) };
      }
    }
  },

  runningClocks: runningBoardClock,

  // Friendly games: the winning team may let the game go on, and players may give the other team time.
  keepPlaying: { opponentClock: (seat) => (seat.startsWith('white') ? 'black' : seat.startsWith('black') ? 'white' : null) },

  onFlag(state, clock) {
    const { result, termination } = board.flagOutcome(state, clock === 'black' ? 'black' : 'white');
    return { state: end(state, result, termination) };
  },

  onAbandon(state, seat) {
    if (state.moves.length < CLOCK_START_PLY) return { state: end(state, null, 'aborted') };
    return { state: end(state, winFor(seat.startsWith('white') ? 'black' : 'white'), 'abandoned') };
  },

  onResume: (state, pausedMs) => ({
    ...state,
    turnStartedAt: state.turnStartedAt + pausedMs,
    log: state.log?.map((m) => ({ ...m, at: m.at + pausedMs })),
  }),

  onAdjudicate(state, result) {
    const { result: gameResult, termination } = outcomeOf(result);
    return end(state, gameResult, termination);
  },

  result: (state) => boardResult(state.outcome),

  view(state, viewer) {
    const chess = board.boardOf(state);
    const seat = viewer ? roleOf(viewer) : null;
    const you = seat && viewer ? { ...seat, solo: solo(viewer, seat.color) } : null;
    const basics = boardBasics(state, chess);
    const myTurn = !state.outcome && you?.color === basics.turn;
    const hand = myTurn && you && (you.solo || (you.role === 'hand' && state.pick));
    const moves = hand ? chess.moves({ verbose: true }).filter((m) => !state.pick || m.piece === state.pick) : [];
    return {
      ...basics,
      moves: state.moves.map((uci, i) => ({ uci, san: state.sans[i] ?? uci, piece: state.pieces[i] ?? 'p' })),
      phase: state.pick ? 'move' : 'pick',
      pick: state.pick,
      drawOffer: state.drawOffer?.by ?? null,
      drawOfferId: state.drawOffer?.id ?? null,
      canAbort: !state.outcome && state.moves.length < CLOCK_START_PLY,
      you,
      pickable: myTurn && you?.role === 'brain' && !you.solo && !state.pick ? pickable(chess) : [],
      legalMoves: moves.map(moveToUci),
      prePick: you && state.prePick?.color === you.color ? state.prePick.piece : null,
    };
  },

  records: (state, ctx) =>
    boardRecord('handbrain', state, ctx, {
      white: teamInfo(ctx.seats, 'white'),
      black: teamInfo(ctx.seats, 'black'),
      timeControl: ctx.config.timeControl,
    }).map((record) => ({
      ...record,
      replay: {
        version: HAND_BRAIN_REPLAY_VERSION,
        start: {
          fen: state.initialFen,
          timeControl: ctx.config.timeControl,
          solo: (['white', 'black'] as const).find((c) => members(ctx.seats, c).length === 1) ?? null,
        },
        moves: (state.log ?? []).map((m) => ({ ...m, at: Math.max(0, m.at - ctx.startedAt) })),
      },
    })),
};
