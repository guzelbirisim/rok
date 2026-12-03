import { hasMatingMaterial, moveToUci, otherSide, positionOutcome, replayMoves, sideOf, uciToMove } from '@chessdc/rules';
import {
  type Color,
  type GameResult,
  type PlayerInfo,
  type SessionResult,
  TERMINATIONS,
  type Termination,
  type TimeControl,
} from '@chessdc/shared';
import type { Chess, Move } from 'chess.js';
import { CommandRejected, type RecordContext, type SessionGameRecord } from '../sessions/types';

/**
 * The shared lifecycle of modes played on one chess.js board (standard, hand and brain, vote):
 * board caching, move history, outcomes, draw offers, clock startup and replay records.
 * Each mode keeps its own rules for who may do what.
 */

export type BoardOutcome = { result: GameResult | null; termination: Termination };

/** What every board mode keeps in its state. */
export interface BoardGame {
  initialFen: string;
  /** UCI moves, parallel to `sans` and `moveTimes`. */
  moves: string[];
  sans: string[];
  moveTimes: number[];
  /** When the side to move got the move, for move times. */
  turnStartedAt: number;
  outcome: BoardOutcome | null;
}

/** Plies after which clocks run and abort is no longer allowed: both sides have moved. */
export const CLOCK_START_PLY = 2;

export const winFor = (color: Color): GameResult => (color === 'white' ? '1-0' : '0-1');

export function turnOf(state: Pick<BoardGame, 'initialFen' | 'moves'>): Color {
  const first: Color = state.initialFen.split(' ')[1] === 'b' ? 'black' : 'white';
  return state.moves.length % 2 === 0 ? first : otherSide(first);
}

interface CachedBoard {
  chess: Chess;
  ply: number;
}

/**
 * Board helpers for one mode's state type. Replaying a whole game per command would be wasteful,
 * so states keep their board alongside. States derived without a move share it; a move advances it
 * in place, and `ply` tells the states it left behind (or fresh from the database) to replay once.
 */
export function createBoards<S extends BoardGame>() {
  const boards = new WeakMap<S, CachedBoard>();

  function cached(state: S): CachedBoard {
    let board = boards.get(state);
    if (board?.ply !== state.moves.length) {
      board = { chess: replayMoves(state.initialFen, state.moves).chess, ply: state.moves.length };
      boards.set(state, board);
    }
    return board;
  }

  /** A new state with the same position, sharing the cached board. */
  function derive(state: S, patch: Partial<S>): S {
    const next = { ...state, ...patch };
    const board = boards.get(state);
    if (board) boards.set(next, board);
    return next;
  }

  return {
    boardOf: (state: S): Chess => cached(state).chess,
    derive,

    /** Ends the game; mode-specific fields reset through `patch`. */
    end(state: S, result: GameResult | null, termination: Termination, patch: Partial<S> = {}): S {
      return derive(state, { ...patch, outcome: { result, termination } });
    },

    /**
     * Plays `uci` for the side to move and records it. Throws 'illegal' if chess.js refuses it.
     * `patch` adds the mode's own fields, given the move and whether it ended the game.
     */
    play(state: S, uci: string, now: number, patch: (move: Move, outcome: BoardOutcome | null) => Partial<S> = () => ({})): S {
      const board = cached(state);
      let move: Move;
      try {
        move = board.chess.move(uciToMove(uci));
      } catch {
        throw new CommandRejected('illegal', "That move isn't allowed");
      }
      board.ply += 1;
      const outcome = positionOutcome(board.chess);
      const next: S = {
        ...state,
        moves: [...state.moves, moveToUci(move)],
        sans: [...state.sans, move.san],
        moveTimes: [...state.moveTimes, now - state.turnStartedAt],
        turnStartedAt: now,
        outcome,
        ...patch(move, outcome),
      };
      boards.set(next, board);
      return next;
    },

    /** A flag loses unless the other side can't mate, which draws. */
    flagOutcome(state: S, flagged: Color): BoardOutcome {
      const winner = otherSide(flagged);
      return { result: hasMatingMaterial(cached(state).chess, winner) ? winFor(winner) : '1/2-1/2', termination: 'timeout' };
    },
  };
}

/** Clock keys ticking: the side to move's, once both sides have moved. */
export function runningBoardClock(state: BoardGame): string[] {
  return state.outcome || state.moves.length < CLOCK_START_PLY ? [] : [turnOf(state)];
}

export const boardClocks = (timeControl: TimeControl | null) => (timeControl ? { white: timeControl, black: timeControl } : null);

export function boardResult(outcome: BoardOutcome | null): SessionResult | null {
  if (!outcome) return null;
  if (outcome.result === null) return { kind: 'aborted', winners: [], reason: outcome.termination };
  if (outcome.result === '1/2-1/2') return { kind: 'draw', winners: [], reason: outcome.termination };
  return { kind: 'win', winners: [outcome.result === '1-0' ? 'white' : 'black'], reason: outcome.termination };
}

/** The position after the last move, for views. */
export function boardBasics(state: BoardGame, chess: Chess) {
  const last = state.moves.at(-1);
  return {
    initialFen: state.initialFen,
    fen: chess.fen(),
    turn: sideOf(chess.turn()),
    lastMove: last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null,
    check: chess.inCheck(),
    outcome: state.outcome,
  };
}

// ---------- draw offers ----------

/** A pending draw offer. `id` grows with every offer, so a late answer can't hit a newer one. */
export interface DrawOffer {
  by: Color;
  id: number;
}

export interface DrawState {
  drawOffer: DrawOffer | null;
  /** Offers made so far; the next offer's id is this plus one. */
  drawOffers: number;
}

export interface DrawCommand {
  action: 'offer' | 'accept' | 'decline';
  /** The offer being answered, as the client saw it. */
  offerId?: number | undefined;
}

/**
 * The draw state after `color` acts, or 'agreed' when both sides want the draw. Offering while the
 * other side offers is agreeing. `selfOffered` is the message for offering twice.
 */
export function drawAfter(state: DrawState, color: Color, command: DrawCommand, selfOffered: string): DrawState | 'agreed' {
  const offer = state.drawOffer;
  const theirs = offer !== null && offer.by !== color;
  if (command.action === 'offer') {
    if (offer?.by === color) throw new CommandRejected('conflict', selfOffered);
    if (theirs) return 'agreed';
    return { drawOffer: { by: color, id: state.drawOffers + 1 }, drawOffers: state.drawOffers + 1 };
  }
  if (!theirs) throw new CommandRejected('conflict', 'There is no draw offer to answer');
  if (command.offerId !== offer.id) throw new CommandRejected('stale', 'That draw offer has changed');
  return command.action === 'accept' ? 'agreed' : { drawOffer: null, drawOffers: state.drawOffers };
}

/** Moving instead of answering declines the other side's offer; the game ending clears any offer. */
export function drawAfterMove(offer: DrawOffer | null, mover: Color, ended: boolean): DrawOffer | null {
  return ended || (offer !== null && offer.by !== mover) ? null : offer;
}

// ---------- replay records ----------

const isTermination = (reason: string): reason is Termination => (TERMINATIONS as readonly string[]).includes(reason);

/** A session result as a board outcome; reasons a board doesn't know become 'abandoned' (wins) or 'unknown'. */
export function outcomeOf(result: SessionResult): BoardOutcome {
  if (result.kind === 'aborted') return { result: null, termination: 'aborted' };
  const gameResult: GameResult = result.kind === 'draw' ? '1/2-1/2' : result.winners.includes('white') ? '1-0' : '0-1';
  return {
    result: gameResult,
    termination: isTermination(result.reason) ? result.reason : result.kind === 'win' ? 'abandoned' : 'unknown',
  };
}

/**
 * The finished board for replay, with the session's result as the authority (an adjudicated
 * session can end differently from the board). Aborted games never happened: no record.
 */
export function boardRecord<Config>(
  mode: string,
  state: BoardGame,
  ctx: RecordContext<Config>,
  players: { white: PlayerInfo; black: PlayerInfo; timeControl: TimeControl | null },
): SessionGameRecord[] {
  const { result, termination } = outcomeOf(ctx.result);
  if (result === null) return [];
  return [
    {
      mode,
      origin: 'live',
      white: players.white,
      black: players.black,
      timeControl: players.timeControl,
      initialFen: state.initialFen,
      moves: state.moves,
      moveTimes: state.moveTimes,
      result,
      termination,
      source: null,
      sessionId: ctx.sessionId,
      guildId: ctx.guildId,
      createdAt: ctx.startedAt,
      endedAt: ctx.endedAt,
    },
  ];
}
