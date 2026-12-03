import { setTimeout as sleep } from 'node:timers/promises';
import { moveToUci, otherSide, START_FEN } from '@chessdc/rules';
import {
  type Color,
  type PlayerInfo,
  RESIGN_VOTE,
  VOTE_TEAM_SIZE,
  type VoteCommand,
  type VoteConfig,
  type VoteMoveSource,
  type VoteTally,
  type VoteView,
  voteCommandSchema,
  voteConfigSchema,
} from '@chessdc/shared';
import { EngineBusyError } from '../../engine/engine';
import {
  type Actor,
  CommandRejected,
  type Mode,
  type ModeContext,
  type ModeTask,
  type SeatAssignment,
  type SeatSpec,
} from '../../sessions/types';
import { type BoardGame, boardBasics, boardRecord, boardResult, createBoards, outcomeOf, turnOf, winFor } from '../board';

/** How long a computer reply waits before asking a busy engine again. */
const ENGINE_RETRY_MS = 2_000;

/** Plies after which a team that leaves forfeits instead of the game being called off. */
const FORFEIT_PLY = 2;

/** The computer's move as a task result; only the server (SYSTEM_ACTOR) may apply it. Null uci: the engine failed. */
interface ComputerMove {
  type: 'computer';
  uci: string | null;
  ply: number;
}

type VoteModeCommand = VoteCommand | ComputerMove;

interface Ballot {
  seatId: string;
  choice: string;
}

export interface VoteState extends BoardGame {
  opponent: VoteConfig['opponent'];
  engineLevel: number;
  voteMs: number;
  /** How each move was chosen and its votes, parallel to `moves`. */
  sources: VoteMoveSource[];
  voteCounts: number[];
  /** Seats of each team still in the game. */
  members: Record<Color, string[]>;
  /** The open vote, oldest ballot first (a changed vote moves to the end). */
  ballots: Ballot[];
  /** When the open vote closes; null while the computer thinks or after the game. */
  deadlineAt: number | null;
}

/** Against the computer, the people play White. */
const COMPUTER: Color = 'black';

function seatsFor(config: VoteConfig): SeatSpec[] {
  const colors: Color[] = config.opponent === 'team' ? ['white', 'black'] : ['white'];
  return colors.flatMap((color) =>
    Array.from({ length: VOTE_TEAM_SIZE }, (_, i) => ({
      id: `${color}-${i + 1}`,
      team: color,
      role: 'voter',
      label: color === 'white' ? 'Team White' : 'Team Black',
      clock: color,
    })),
  );
}

const teamOfSeat = (seatId: string): Color => (seatId.startsWith('black') ? 'black' : 'white');

const board = createBoards<VoteState>();
const { boardOf, derive } = board;

const end = (state: VoteState, result: Parameters<typeof board.end>[1], termination: Parameters<typeof board.end>[2]) =>
  board.end(state, result, termination, { ballots: [], deadlineAt: null });

/** The vote a side to move gets: a fresh window for a team, nothing while the computer thinks. */
function openTurn(state: VoteState, now: number): VoteState {
  const computerToMove = state.opponent === 'computer' && turnOf(state) === COMPUTER;
  return derive(state, { ballots: [], deadlineAt: computerToMove ? null : now + state.voteMs, turnStartedAt: now });
}

function play(state: VoteState, uci: string, by: VoteMoveSource, votes: number, now: number): VoteState {
  const next = board.play(state, uci, now, () => ({
    sources: [...state.sources, by],
    voteCounts: [...state.voteCounts, votes],
    ballots: [],
    deadlineAt: null,
  }));
  return next.outcome ? next : openTurn(next, now);
}

function randomMove(state: VoteState, ctx: ModeContext): string {
  const moves = boardOf(state).moves({ verbose: true });
  const move = moves[Math.min(moves.length - 1, Math.floor(ctx.random() * moves.length))];
  if (!move) throw new Error('No legal move in a running vote game');
  return moveToUci(move);
}

/** Tallies, most votes first; ties go to the choice whose first standing ballot came earliest. */
function tally(ballots: Ballot[]): VoteTally[] {
  const counts = new Map<string, number>();
  for (const b of ballots) counts.set(b.choice, (counts.get(b.choice) ?? 0) + 1);
  // Map order is first-ballot order, and sort is stable.
  return [...counts].map(([choice, votes]) => ({ choice, votes })).sort((a, b) => b.votes - a.votes);
}

/** Ends the open vote: the winning choice plays, or a random move when nobody voted. */
function closeVote(state: VoteState, ctx: ModeContext): VoteState {
  const top = tally(state.ballots)[0];
  if (!top) return play(state, randomMove(state, ctx), 'random', 0, ctx.now);
  if (top.choice === RESIGN_VOTE) return end(state, winFor(otherSide(turnOf(state))), 'resign');
  return play(state, top.choice, 'vote', top.votes, ctx.now);
}

/** Closes the vote early once every connected member of the voting team has voted. */
function closeIfEveryoneVoted(state: VoteState, ctx: ModeContext): VoteState {
  if (state.outcome || state.deadlineAt === null) return state;
  const team = state.members[turnOf(state)];
  const connected = ctx.connectedSeats ? team.filter((s) => ctx.connectedSeats?.includes(s)) : team;
  if (connected.length === 0 || !connected.every((s) => state.ballots.some((b) => b.seatId === s))) return state;
  return closeVote(state, ctx);
}

function vote(state: VoteState, actor: Actor, command: VoteCommand, ctx: ModeContext): VoteState {
  if (command.ply !== state.moves.length) throw new CommandRejected('stale', 'That vote is over');
  const turn = turnOf(state);
  const seatId = actor.seatIds.find((s) => state.members[turn].includes(s));
  if (!seatId) {
    const playing = actor.seatIds.some((s) => state.members[otherSide(turn)].includes(s));
    throw new CommandRejected('not_your_turn', playing ? "It's the other side's turn" : "You're not playing in this game");
  }
  if (state.deadlineAt === null) throw new CommandRejected('not_your_turn', 'Wait for the next vote');
  if (
    command.choice !== RESIGN_VOTE &&
    !boardOf(state)
      .moves({ verbose: true })
      .some((m) => moveToUci(m) === command.choice)
  ) {
    throw new CommandRejected('illegal', "That move isn't allowed");
  }
  const ballots = [...state.ballots.filter((b) => b.seatId !== seatId), { seatId, choice: command.choice }];
  return closeIfEveryoneVoted(derive(state, { ballots }), ctx);
}

function computerMove(state: VoteState, command: ComputerMove, ctx: ModeContext): VoteState {
  if (state.opponent !== 'computer' || turnOf(state) !== COMPUTER || state.outcome || command.ply !== state.moves.length) {
    throw new CommandRejected('stale', 'The computer move came too late');
  }
  const legal =
    command.uci !== null &&
    boardOf(state)
      .moves({ verbose: true })
      .some((m) => moveToUci(m) === command.uci);
  return play(state, legal && command.uci ? command.uci : randomMove(state, ctx), 'computer', 0, ctx.now);
}

/** Everyone who sat on the team, including members who left. */
function teamInfo(seats: SeatAssignment[], color: Color): PlayerInfo {
  const members = seats.flatMap((s) => (s.user && teamOfSeat(s.seatId) === color ? [s.user] : []));
  return { kind: 'team', name: color === 'white' ? 'Team White' : 'Team Black', members };
}

/**
 * Vote chess: each team votes on its move during a timed window; the most voted move plays when
 * it closes (early once every connected member voted). Ties go to the earliest standing vote, and
 * a vote nobody joined plays a random legal move. Against the computer the server engine replies
 * through a mode task, so the session never waits on it.
 */
export const voteMode: Mode<VoteConfig, VoteState, VoteModeCommand, VoteView> = {
  id: 'vote',
  configSchema: voteConfigSchema,
  commandSchema: voteCommandSchema,

  seats: seatsFor,
  minOccupied: (config) => (config.opponent === 'team' ? 2 : 1),
  startProblem(config, occupied) {
    if (config.opponent !== 'team') return null;
    const missing = (['white', 'black'] as const).find((team) => !occupied.some((s) => teamOfSeat(s) === team));
    return missing ? `Team ${missing === 'white' ? 'White' : 'Black'} needs a player` : null;
  },
  clocks: () => null,
  // Teams keep their members and swap colors; against the computer nothing changes.
  rematchSeats: (config, previous) =>
    config.opponent === 'team' ? [...previous.slice(VOTE_TEAM_SIZE), ...previous.slice(0, VOTE_TEAM_SIZE)] : previous,

  init: (config, occupied, ctx) =>
    openTurn(
      {
        opponent: config.opponent,
        engineLevel: config.engineLevel,
        voteMs: config.voteSeconds * 1000,
        initialFen: START_FEN,
        moves: [],
        sans: [],
        sources: [],
        voteCounts: [],
        moveTimes: [],
        turnStartedAt: ctx.now,
        members: {
          white: occupied.filter((s) => teamOfSeat(s) === 'white'),
          black: occupied.filter((s) => teamOfSeat(s) === 'black'),
        },
        ballots: [],
        deadlineAt: null,
        outcome: null,
      },
      ctx.now,
    ),

  // Votes carry their ply; the computer's move is checked against the position.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    if (state.outcome) throw new CommandRejected('conflict', 'This game is over');
    if (command.type === 'computer') {
      if (!actor.system) throw new CommandRejected('not_your_turn', 'Only the computer plays its moves');
      return { state: computerMove(state, command, ctx) };
    }
    return { state: vote(state, actor, command, ctx) };
  },

  runningClocks: () => [],
  deadline: (state) => state.deadlineAt,
  onDeadline: (state, ctx) => ({ state: closeVote(state, ctx) }),
  onPresence(state, ctx) {
    const next = closeIfEveryoneVoted(state, ctx);
    return next === state ? null : { state: next };
  },

  task(state): ModeTask<VoteModeCommand> | null {
    if (state.outcome || state.opponent !== 'computer' || turnOf(state) !== COMPUTER) return null;
    const ply = state.moves.length;
    return {
      key: `computer:${ply}`,
      async run({ engine, signal, sessionId }) {
        for (;;) {
          try {
            const uci = await engine.chooseMove(state.initialFen, state.engineLevel, {
              moves: state.moves,
              signal,
              owner: `session:${sessionId}`,
            });
            return { type: 'computer', uci, ply };
          } catch (err) {
            if (signal.aborted) throw err;
            // A full queue clears soon; anything else is a broken engine, so a random move keeps the game going.
            if (!(err instanceof EngineBusyError)) {
              console.error('The vote game engine failed; playing a random move', err);
              return { type: 'computer', uci: null, ply };
            }
            await sleep(ENGINE_RETRY_MS, undefined, { signal });
          }
        }
      },
    };
  },

  onFlag: (state) => ({ state }),

  onAbandon(state, seatId, ctx) {
    const team = teamOfSeat(seatId);
    const members = { ...state.members, [team]: state.members[team].filter((s) => s !== seatId) };
    const next = derive(state, { members, ballots: state.ballots.filter((b) => b.seatId !== seatId) });
    if (members[team].length > 0) return { state: closeIfEveryoneVoted(next, ctx) };
    if (state.moves.length < FORFEIT_PLY) return { state: end(next, null, 'aborted') };
    return { state: end(next, winFor(otherSide(team)), 'abandoned') };
  },

  // Nobody is watching: against the computer the people walked away (the computer wins once both
  // sides moved); between teams nobody is to blame, so the game is called off.
  onIdle(state) {
    if (state.opponent === 'computer' && state.moves.length >= FORFEIT_PLY) return { state: end(state, winFor(COMPUTER), 'abandoned') };
    return { state: end(state, null, 'aborted') };
  },

  onAdjudicate(state, result) {
    const { result: gameResult, termination } = outcomeOf(result);
    return end(state, gameResult, termination);
  },

  onResume: (state, pausedMs) => ({
    ...state,
    turnStartedAt: state.turnStartedAt + pausedMs,
    deadlineAt: state.deadlineAt === null ? null : state.deadlineAt + pausedMs,
  }),

  result: (state) => boardResult(state.outcome),

  view(state, viewer) {
    const chess = boardOf(state);
    const basics = boardBasics(state, chess);
    const turn = basics.turn;
    const you = viewer?.seatIds.map(teamOfSeat)[0] ?? null;
    const voting = !state.outcome && state.deadlineAt !== null;
    // Only current members of the voting team see its ballots; someone who left keeps their team for history only.
    const mySeat = viewer?.seatIds.find((s) => state.members[turn].includes(s));
    const insider = voting && mySeat !== undefined;
    return {
      ...basics,
      moves: state.moves.map((uci, i) => ({
        uci,
        san: state.sans[i] ?? uci,
        by: state.sources[i] ?? 'vote',
        votes: state.voteCounts[i] ?? 0,
      })),
      opponent: state.opponent,
      computer: state.opponent === 'computer' ? COMPUTER : null,
      phase: state.outcome ? 'over' : voting ? 'voting' : 'thinking',
      deadlineAt: state.deadlineAt,
      you,
      members: state.members,
      voteCount: state.ballots.length,
      tally: insider ? tally(state.ballots) : null,
      voted: insider ? state.ballots.map((b) => b.seatId) : null,
      myVote: insider ? (state.ballots.find((b) => b.seatId === mySeat)?.choice ?? null) : null,
      legalMoves: insider ? chess.moves({ verbose: true }).map(moveToUci) : [],
    };
  },

  records(state, ctx) {
    const side = (color: Color): PlayerInfo =>
      state.opponent === 'computer' && color === COMPUTER ? { kind: 'ai', level: state.engineLevel } : teamInfo(ctx.seats, color);
    return boardRecord('vote', state, ctx, { white: side('white'), black: side('black'), timeControl: null });
  },
};
