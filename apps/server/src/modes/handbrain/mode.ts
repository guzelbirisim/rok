import { moveToUci, otherSide, START_FEN } from '@rok/rules';
import {
  type Color,
  HAND_BRAIN_PIECES,
  type HandBrainCommand,
  type HandBrainConfig,
  type HandBrainPiece,
  type HandBrainRole,
  type HandBrainView,
  handBrainCommandSchema,
  handBrainConfigSchema,
  type PlayerInfo,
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
}

const PIECE_NAMES: Record<HandBrainPiece, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

const seatId = (color: Color, role: HandBrainRole) => `${color}-${role}`;

/** Every seat's team color and role, in seat order. */
const PLACES = (['white', 'black'] as const).flatMap((color) => (['brain', 'hand'] as const).map((role) => ({ color, role })));

const SEATS: SeatSpec[] = PLACES.map(({ color, role }) => ({
  id: seatId(color, role),
  team: color,
  role,
  label: `${color === 'white' ? 'White' : 'Black'} ${role}`,
  clock: color,
}));

const board = createBoards<HandBrainState>();

function roleOf(actor: Actor): { color: Color; role: HandBrainRole } | null {
  return PLACES.find((p) => actor.seatIds.includes(seatId(p.color, p.role))) ?? null;
}

function sitsAs(actor: Actor, color: Color, role: HandBrainRole): boolean {
  return actor.seatIds.includes(seatId(color, role));
}

const end = (state: HandBrainState, result: Parameters<typeof board.end>[1], termination: Parameters<typeof board.end>[2]) =>
  board.end(state, result, termination, { pick: null, drawOffer: null });

/** Piece types of the side to move that have at least one legal move. */
function pickable(chess: Chess): HandBrainPiece[] {
  const types = new Set(chess.moves({ verbose: true }).map((m) => m.piece));
  return HAND_BRAIN_PIECES.filter((p) => types.has(p));
}

function assertTurn(state: HandBrainState, actor: Actor, role: HandBrainRole, ply: number): Color {
  if (ply !== state.moves.length) throw new CommandRejected('stale', 'The position changed before that arrived');
  const turn = turnOf(state);
  if (sitsAs(actor, turn, role)) return turn;
  if (sitsAs(actor, turn, role === 'brain' ? 'hand' : 'brain')) {
    throw new CommandRejected('not_your_turn', role === 'brain' ? 'Only your brain picks the piece' : 'Only your hand moves the pieces');
  }
  throw new CommandRejected('not_your_turn', "It's not your team's turn");
}

function pick(state: HandBrainState, actor: Actor, piece: HandBrainPiece, ply: number): HandBrainState {
  assertTurn(state, actor, 'brain', ply);
  if (state.pick) throw new CommandRejected('conflict', `You already picked the ${PIECE_NAMES[state.pick]}`);
  if (!pickable(board.boardOf(state)).includes(piece)) throw new CommandRejected('illegal', `No ${PIECE_NAMES[piece]} can move right now`);
  return board.derive(state, { pick: piece });
}

function play(state: HandBrainState, actor: Actor, uci: string, ply: number, now: number): Applied<HandBrainState> {
  const color = assertTurn(state, actor, 'hand', ply);
  const called = state.pick;
  if (!called) throw new CommandRejected('not_your_turn', 'Wait for your brain to pick a piece');
  const piece = board.boardOf(state).get(uci.slice(0, 2) as Square)?.type;
  if (piece && piece !== called)
    throw new CommandRejected('illegal', `Your brain said ${PIECE_NAMES[called]}. Move a ${PIECE_NAMES[called]}.`);
  const next = board.play(state, uci, now, (_move, outcome) => ({
    pieces: [...state.pieces, called],
    pick: null,
    drawOffer: drawAfterMove(state.drawOffer, color, outcome !== null),
  }));
  return { state: next, turnEndedFor: [color] };
}

function teamInfo(seats: SeatAssignment[], color: Color): PlayerInfo {
  const members = (['brain', 'hand'] as const).flatMap((role) => {
    const user = seats.find((s) => s.seatId === seatId(color, role))?.user;
    return user ? [user] : [];
  });
  return { kind: 'team', name: members.map((m) => m.name).join(' & ') || 'Empty team', members };
}

/**
 * Hand and brain: two teams of two. On each turn the team's brain names a piece type that can
 * move, then the team's hand moves a piece of that type (the call is final). Everything else,
 * clocks included, works like standard chess; each team shares one clock across both phases.
 */
export const handBrainMode: Mode<HandBrainConfig, HandBrainState, HandBrainCommand, HandBrainView> = {
  id: 'handbrain',
  configSchema: handBrainConfigSchema,
  commandSchema: handBrainCommandSchema,

  seats: () => SEATS,
  minOccupied: () => SEATS.length,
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
    drawOffer: null,
    drawOffers: 0,
    outcome: null,
  }),

  // Picks and moves carry their ply and draw answers their offer; the rest is safe at any revision.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const you = roleOf(actor);
    if (!you) throw new CommandRejected('not_your_turn', "You're not playing in this game");
    switch (command.type) {
      case 'pick':
        return { state: pick(state, actor, command.piece, command.ply) };
      case 'move':
        return play(state, actor, command.uci, command.ply, ctx.now);
      case 'resign':
        return { state: end(state, winFor(otherSide(you.color)), 'resign') };
      case 'abort':
        if (state.moves.length >= CLOCK_START_PLY) throw new CommandRejected('conflict', 'Too late to abort. You can resign instead.');
        return { state: end(state, null, 'aborted') };
      case 'draw': {
        const next = drawAfter(state, you.color, command, 'Your team already offered a draw');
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

  onResume: (state, pausedMs) => ({ ...state, turnStartedAt: state.turnStartedAt + pausedMs }),

  onAdjudicate(state, result) {
    const { result: gameResult, termination } = outcomeOf(result);
    return end(state, gameResult, termination);
  },

  result: (state) => boardResult(state.outcome),

  view(state, viewer) {
    const chess = board.boardOf(state);
    const you = viewer ? roleOf(viewer) : null;
    const basics = boardBasics(state, chess);
    const myTurn = !state.outcome && you?.color === basics.turn;
    return {
      ...basics,
      moves: state.moves.map((uci, i) => ({ uci, san: state.sans[i] ?? uci, piece: state.pieces[i] ?? 'p' })),
      phase: state.pick ? 'move' : 'pick',
      pick: state.pick,
      drawOffer: state.drawOffer?.by ?? null,
      drawOfferId: state.drawOffer?.id ?? null,
      canAbort: !state.outcome && state.moves.length < CLOCK_START_PLY,
      you,
      pickable: myTurn && you?.role === 'brain' && !state.pick ? pickable(chess) : [],
      legalMoves:
        myTurn && you?.role === 'hand' && state.pick
          ? chess
              .moves({ verbose: true })
              .filter((m) => m.piece === state.pick)
              .map(moveToUci)
          : [],
    };
  },

  records: (state, ctx) =>
    boardRecord('handbrain', state, ctx, {
      white: teamInfo(ctx.seats, 'white'),
      black: teamInfo(ctx.seats, 'black'),
      timeControl: ctx.config.timeControl,
    }),
};
