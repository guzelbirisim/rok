import {
  BUGHOUSE_BOARDS,
  BUGHOUSE_REPLAY_VERSION,
  BUGHOUSE_SEATS,
  BUGHOUSE_TEAMS,
  type BughouseBoardId,
  type BughouseBoardView,
  type BughouseCommand,
  type BughouseConfig,
  type BughouseHintView,
  type BughouseLegal,
  type BughouseMove,
  type BughouseReplayMove,
  type BughouseSeat,
  type BughouseTeam,
  type BughouseTermination,
  type BughouseView,
  bughouseCommandSchema,
  bughouseConfigSchema,
  type Color,
  type GameSeat,
  type PlayerInfo,
  type PublicUser,
  type ReplayMove,
} from '@rok/shared';
import { type Actor, type Applied, CommandRejected, type Mode, type SeatAssignment, type SeatSpec } from '../../sessions/types';
import { outcomeOf } from '../board';
import {
  boardFen,
  legalDrops,
  legalMoves,
  moveSquares,
  parseMove,
  parsePosition,
  playMove,
  pocketOf,
  pocketString,
  promotedSquares,
  START_FEN,
  serialize,
  statusOf,
} from './position';

interface BoardState {
  /** Crazyhouse FEN: pieces, pockets and promoted marks. Pockets depend on the other board, so the FEN is the truth, not the moves. */
  fen: string;
  moves: BughouseMove[];
}

export interface BughouseState {
  boards: Record<BughouseBoardId, BoardState>;
  hints: BughouseHintView[];
  outcome: BughouseView['outcome'];
  /** Every move of both boards in order, for the stored replay; `at` is the server time it was played. Absent in games started before replays. */
  log?: ReplayMove<BughouseReplayMove>[];
}

/** Quick-chat lines kept per game; older ones scroll away. */
const MAX_HINTS = 8;

const NO_DROPS: BughouseLegal['drops'] = { p: [], n: [], b: [], r: [], q: [] };
const NOTHING: BughouseLegal = { moves: [], drops: NO_DROPS };

const seatOf = (board: BughouseBoardId, color: Color): BughouseSeat => `${board}-${color}`;
const boardOfSeat = (seat: BughouseSeat): BughouseBoardId => (seat.startsWith('a') ? 'a' : 'b');
const colorOfSeat = (seat: BughouseSeat): Color => (seat.endsWith('white') ? 'white' : 'black');
const otherTeam = (team: BughouseTeam): BughouseTeam => (team === 'team1' ? 'team2' : 'team1');

/** Board A white and board B black play together, and so do board A black and board B white. */
export const teamOf = (seat: BughouseSeat): BughouseTeam => (seat === 'a-white' || seat === 'b-black' ? 'team1' : 'team2');

const isSeat = (id: string): id is BughouseSeat => (BUGHOUSE_SEATS as readonly string[]).includes(id);
const SEAT_LABELS: Record<BughouseSeat, string> = {
  'a-white': /*i18n*/ 'Board 1 White',
  'a-black': /*i18n*/ 'Board 1 Black',
  'b-white': /*i18n*/ 'Board 2 White',
  'b-black': /*i18n*/ 'Board 2 Black',
};

const SEATS: SeatSpec[] = BUGHOUSE_SEATS.map((id) => ({
  id,
  team: teamOf(id),
  role: 'player',
  label: SEAT_LABELS[id],
  clock: id,
}));

/** The viewer's seats in seat order, so board A comes first for someone playing both boards. */
const mySeats = (actor: Actor): BughouseSeat[] => BUGHOUSE_SEATS.filter((s) => actor.seatIds.includes(s));

const turnOf = (board: BoardState): Color => (board.fen.split(' ')[1] === 'b' ? 'black' : 'white');

function end(state: BughouseState, winner: BughouseTeam | null, board: BughouseBoardId | null, reason: BughouseTermination): BughouseState {
  return { ...state, outcome: { winner, board, reason } };
}

function play(state: BughouseState, actor: Actor, id: BughouseBoardId, notation: string, ply: number, now: number): Applied<BughouseState> {
  const board = state.boards[id];
  const seat = seatOf(id, turnOf(board));
  if (!actor.seatIds.includes(seat)) {
    const onBoard = actor.seatIds.some((s) => isSeat(s) && boardOfSeat(s) === id);
    throw new CommandRejected('not_your_turn', onBoard ? /*i18n*/ "It's not your turn" : /*i18n*/ "You're not playing on that board");
  }
  if (ply !== board.moves.length) throw new CommandRejected('stale', /*i18n*/ 'The position changed before your move arrived');
  const move = parseMove(notation);
  const pos = parsePosition(board.fen);
  const partnerId: BughouseBoardId = id === 'a' ? 'b' : 'a';
  const partnerPos = parsePosition(state.boards[partnerId].fen);
  const san = move && playMove(pos, partnerPos, move);
  if (!san) {
    throw new CommandRejected(
      'illegal',
      notation.includes('@') ? /*i18n*/ "You can't drop that piece there" : /*i18n*/ "That move isn't allowed",
    );
  }
  const pockets = { [id]: pocketString(pos), [partnerId]: pocketString(partnerPos) } as Record<BughouseBoardId, string>;
  const logged: ReplayMove<BughouseReplayMove> = {
    by: seat,
    at: now,
    move: { board: id, uci: notation, san, fen: boardFen(pos), pockets },
  };
  const next: BughouseState = {
    ...state,
    boards: {
      ...state.boards,
      [id]: { fen: serialize(pos), moves: [...board.moves, { uci: notation, san }] },
      [partnerId]: { ...state.boards[partnerId], fen: serialize(partnerPos) },
    } as BughouseState['boards'],
    log: [...(state.log ?? []), logged],
  };
  const mated = statusOf(pos) === 'checkmate';
  return { state: mated ? end(next, teamOf(seat), id, 'checkmate') : next, turnEndedFor: [seat] };
}

function boardView(state: BughouseState, id: BughouseBoardId): BughouseBoardView {
  const board = state.boards[id];
  const pos = parsePosition(board.fen);
  const last = board.moves.at(-1);
  return {
    id,
    fen: boardFen(pos),
    turn: pos.turn,
    moves: board.moves,
    lastMove: last ? moveSquares(last.uci) : null,
    check: pos.isCheck(),
    waiting: !state.outcome && statusOf(pos) === 'waiting',
    promoted: promotedSquares(pos),
    pockets: { white: pocketOf(pos, 'white'), black: pocketOf(pos, 'black') },
    seats: { white: seatOf(id, 'white'), black: seatOf(id, 'black') },
  };
}

/** What `seats` may play on board `id` now. */
function legalOn(state: BughouseState, id: BughouseBoardId, seats: BughouseSeat[]): BughouseLegal {
  if (state.outcome || !seats.includes(seatOf(id, turnOf(state.boards[id])))) return NOTHING;
  const pos = parsePosition(state.boards[id].fen);
  return { moves: legalMoves(pos), drops: legalDrops(pos) };
}

/** A team for the stored game: its players, each once (the 2v1 solo player sits in both seats). */
function teamInfo(seats: SeatAssignment[], team: BughouseTeam): PlayerInfo {
  const members = new Map<string, PublicUser>();
  for (const s of seats) if (s.user && isSeat(s.seatId) && teamOf(s.seatId) === team) members.set(s.user.id, s.user);
  const list = [...members.values()];
  return { kind: 'team', name: list.map((m) => m.name).join(' & ') || 'Empty team', members: list };
}

/**
 * Bughouse on two chessops crazyhouse boards (rules as on chess.com: captures go to the partner,
 * promoted pieces return as pawns, pawns never drop on the first or last rank, a check a drop
 * could block is not mate). The match ends as soon as either board ends, and that board's
 * winning team wins. Stalemate does not end anything: the stuck player waits for a piece.
 * All four clocks start together and both boards' clocks run at once.
 * Three players make a 2v1: the one alone on a team takes both of its seats and plays both boards,
 * each on its own clock, and their captures land in their own pocket on the other board.
 */
export const bughouseMode: Mode<BughouseConfig, BughouseState, BughouseCommand, BughouseView> = {
  id: 'bughouse',
  configSchema: bughouseConfigSchema,
  commandSchema: bughouseCommandSchema,

  seats: () => SEATS,
  minOccupied: () => 3,

  // 2v1: the player alone on a team also takes its empty seat.
  fillSeats: (_config, seats) =>
    seats.map((s) => {
      if (s.user || !isSeat(s.seatId)) return s;
      const team = teamOf(s.seatId);
      const mate = seats.find((o) => o.user && isSeat(o.seatId) && teamOf(o.seatId) === team);
      return mate ? { ...s, user: mate.user, ready: true } : s;
    }),

  clocks: (config) => Object.fromEntries(BUGHOUSE_SEATS.map((seat) => [seat, config.timeControl])),

  // Same partners, everyone switches boards and colors: a-white <-> b-black, a-black <-> b-white.
  rematchSeats: (_config, previous) => [previous[3] ?? null, previous[2] ?? null, previous[1] ?? null, previous[0] ?? null],

  init: () => ({
    boards: { a: { fen: START_FEN, moves: [] }, b: { fen: START_FEN, moves: [] } },
    hints: [],
    outcome: null,
    log: [],
  }),

  // Moves carry their board's ply; resign and hints are fine at any revision.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const seat = mySeats(actor)[0];
    if (!seat) throw new CommandRejected('not_your_turn', /*i18n*/ "You're not playing in this game");
    if (state.outcome) throw new CommandRejected('conflict', /*i18n*/ 'The game is over');
    switch (command.type) {
      case 'move':
        return play(state, actor, command.board, command.move, command.ply, ctx.now);
      case 'resign':
        return { state: end(state, otherTeam(teamOf(seat)), boardOfSeat(seat), 'resign') };
      case 'hint': {
        // Ids keep counting past the trimmed history, so the web can tell every hint apart.
        const id = (state.hints.at(-1)?.id ?? 0) + 1;
        return { state: { ...state, hints: [...state.hints, { id, seat, hint: command.hint, at: ctx.now }].slice(-MAX_HINTS) } };
      }
    }
  },

  runningClocks: (state) => (state.outcome ? [] : BUGHOUSE_BOARDS.map((id) => seatOf(id, turnOf(state.boards[id])))),

  // Friendly games: a flag pauses both boards for the winning team, and players may give time to
  // the opponent on their own board.
  keepPlaying: {
    opponentClock: (seatId) => (isSeat(seatId) ? seatOf(boardOfSeat(seatId), colorOfSeat(seatId) === 'white' ? 'black' : 'white') : null),
  },

  onFlag(state, clock) {
    const seat = isSeat(clock) ? clock : 'a-white';
    return { state: end(state, otherTeam(teamOf(seat)), boardOfSeat(seat), 'timeout') };
  },

  // Both boards' clocks can run out at the same instant; most often both whites who never moved.
  onSimultaneousFlags(state, clocks, ctx) {
    const teams = new Set(clocks.filter(isSeat).map(teamOf));
    if (teams.size < 2) return bughouseMode.onFlag(state, clocks[0] ?? 'a-white', ctx);
    // Neither team lost first: nobody played at all is no game, otherwise it's a draw.
    const untouched = BUGHOUSE_BOARDS.every((id) => state.boards[id].moves.length === 0);
    return { state: end(state, null, null, untouched ? 'aborted' : 'timeout') };
  },

  onAbandon(state, seatId) {
    if (BUGHOUSE_BOARDS.every((id) => state.boards[id].moves.length === 0)) return { state: end(state, null, null, 'aborted') };
    const seat = isSeat(seatId) ? seatId : 'a-white';
    return { state: end(state, otherTeam(teamOf(seat)), boardOfSeat(seat), 'abandoned') };
  },

  result(state) {
    const outcome = state.outcome;
    if (!outcome) return null;
    if (!outcome.winner) return { kind: outcome.reason === 'aborted' ? 'aborted' : 'draw', winners: [], reason: outcome.reason };
    return { kind: 'win', winners: [outcome.winner], reason: outcome.reason };
  },

  view(state, viewer) {
    const seats = viewer ? mySeats(viewer) : [];
    const seat = seats[0];
    const you = seat ? { seat, board: boardOfSeat(seat), color: colorOfSeat(seat), team: teamOf(seat), seats } : null;
    return {
      boards: { a: boardView(state, 'a'), b: boardView(state, 'b') },
      you,
      legal: { a: legalOn(state, 'a', seats), b: legalOn(state, 'b', seats) },
      hints: you ? state.hints.filter((h) => teamOf(h.seat) === you.team) : [],
      outcome: state.outcome,
    };
  },

  // One record for the match: both boards are in the replay; white and black hold the two teams.
  records(state, ctx) {
    // Team 1 plays White on board A, so it is the record's White.
    const { result, termination } = outcomeOf({
      ...ctx.result,
      winners: ctx.result.winners.map((w) => (w === 'team1' ? 'white' : 'black')),
    });
    if (result === null) return [];
    const seats: GameSeat[] = ctx.seats.flatMap((s) =>
      s.user && isSeat(s.seatId) ? [{ seat: s.seatId, team: teamOf(s.seatId), player: { kind: 'user', user: s.user } }] : [],
    );
    const fen = boardFen(parsePosition(START_FEN));
    return [
      {
        mode: 'bughouse',
        origin: 'live',
        white: teamInfo(ctx.seats, 'team1'),
        black: teamInfo(ctx.seats, 'team2'),
        timeControl: ctx.config.timeControl,
        initialFen: fen,
        moves: [],
        moveTimes: null,
        result,
        termination,
        source: null,
        sessionId: ctx.sessionId,
        guildId: ctx.guildId,
        createdAt: ctx.startedAt,
        endedAt: ctx.endedAt,
        meta: { seats, winners: ctx.result.winners.filter((w) => (BUGHOUSE_TEAMS as readonly string[]).includes(w)) },
        replay: {
          version: BUGHOUSE_REPLAY_VERSION,
          start: { timeControl: ctx.config.timeControl, fen },
          moves: (state.log ?? []).map((m) => ({ ...m, at: Math.max(0, m.at - ctx.startedAt) })),
        },
      },
    ];
  },
};
