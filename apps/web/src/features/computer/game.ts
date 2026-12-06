import { otherSide, positionOutcome, replayMoves, type Side, START_FEN, toPgn } from '@rok/rules';
import type { GameResult, Termination, TimeControl } from '@rok/shared';
// Relative, not '@/': the pure helpers here are unit-tested without the app's path alias.
import { localStore } from '../../lib/storage';

/** Clock choices on the bot picker; 'none' plays without a clock. */
export const CLOCK_CHOICES = {
  none: null,
  '10+0': { initialMs: 10 * 60_000, incrementMs: 0 },
  '5+3': { initialMs: 5 * 60_000, incrementMs: 3000 },
} as const satisfies Record<string, TimeControl | null>;
export type ClockChoice = keyof typeof CLOCK_CHOICES;

export interface ComputerSettings {
  level: number;
  color: Side | 'random';
  hints: boolean;
  takebacks: boolean;
  clock: ClockChoice;
}

export interface GameEnd {
  result: GameResult;
  termination: Termination;
}

export interface ComputerGame {
  v: 2;
  /** This game's own id; sent with the save so a repeated save is stored once. */
  id: string;
  level: number;
  /** The player's color. */
  color: Side;
  hints: boolean;
  takebacks: boolean;
  /** Time control; null or missing (games saved before clocks existed) means untimed. */
  clock?: TimeControl | null;
  /** UCI moves from the starting position. */
  moves: string[];
  /** Milliseconds each move took, parallel to `moves`. */
  moveTimes: number[];
  hintsUsed: number;
  takebacksUsed: number;
  startedAt: number;
  end: GameEnd | null;
  /** Server id once the finished game is saved. */
  savedId: string | null;
}

const GAME_KEY = 'chessdc.computer.game';
const SETTINGS_KEY = 'chessdc.computer.settings';

export const DEFAULT_SETTINGS: ComputerSettings = { level: 2, color: 'white', hints: true, takebacks: true, clock: 'none' };

/** Persistence is a convenience: with blocked storage the game keeps working in memory. */
function readJson(key: string): unknown {
  try {
    return JSON.parse(localStore.get(key) ?? 'null');
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (value === null) localStore.remove(key);
  else localStore.set(key, JSON.stringify(value));
}

/** The game in progress (or just finished) from a previous visit; null if none or unreadable. */
export function loadGame(): ComputerGame | null {
  const g = readJson(GAME_KEY) as ComputerGame | null;
  if (g?.v !== 2 || typeof g.id !== 'string' || !Array.isArray(g.moves) || !Array.isArray(g.moveTimes)) return null;
  try {
    replayMoves(START_FEN, g.moves);
    return g;
  } catch {
    return null;
  }
}

export function storeGame(game: ComputerGame | null): void {
  writeJson(GAME_KEY, game);
}

/**
 * Records the server id of a saved game in storage, even if the screen that saved it is gone,
 * so returning to /computer doesn't save it again. Only touches the stored game with that id.
 */
export function markSaved(gameId: string, savedId: string): void {
  const stored = loadGame();
  if (stored?.id === gameId && stored.savedId !== savedId) storeGame({ ...stored, savedId });
}

export function loadSettings(): ComputerSettings {
  const s = readJson(SETTINGS_KEY) as Partial<ComputerSettings> | null;
  const merged = { ...DEFAULT_SETTINGS, ...s };
  return merged.clock in CLOCK_CHOICES ? merged : { ...merged, clock: DEFAULT_SETTINGS.clock };
}

export function storeSettings(s: ComputerSettings): void {
  writeJson(SETTINGS_KEY, s);
}

export function newGame(s: ComputerSettings, now: number, random: () => number = Math.random, id = crypto.randomUUID()): ComputerGame {
  const color = s.color === 'random' ? (random() < 0.5 ? 'white' : 'black') : s.color;
  return {
    v: 2,
    id,
    level: s.level,
    color,
    hints: s.hints,
    takebacks: s.takebacks,
    clock: CLOCK_CHOICES[s.clock] ?? null,
    moves: [],
    moveTimes: [],
    hintsUsed: 0,
    takebacksUsed: 0,
    startedAt: now,
    end: null,
    savedId: null,
  };
}

/** Plays a move and ends the game if the position decides it. */
export function withMove(game: ComputerGame, uci: string, ms: number): ComputerGame {
  const moves = [...game.moves, uci];
  const { chess } = replayMoves(START_FEN, moves);
  return { ...game, moves, moveTimes: [...game.moveTimes, ms], end: positionOutcome(chess) };
}

const moverOf = (ply: number): Side => (ply % 2 === 0 ? 'white' : 'black');

/** Moves left after taking back the player's last move (and the computer's reply); null if there is nothing to take back. */
export function takebackMoves(game: ComputerGame): string[] | null {
  let n = game.moves.length;
  while (n > 0 && moverOf(n - 1) !== game.color) n--;
  return n === 0 ? null : game.moves.slice(0, n - 1);
}

/**
 * Keeps playing a finished game from before the player's last move, as a new game: the finished
 * one stays saved as it ended, and this one saves under its own id when it ends. Null if there is
 * nothing of the player's to take back.
 */
export function continueAfterEnd(game: ComputerGame, id: string = crypto.randomUUID()): ComputerGame | null {
  const moves = takebackMoves(game);
  if (!moves) return null;
  return {
    ...game,
    id,
    moves,
    moveTimes: game.moveTimes.slice(0, moves.length),
    takebacksUsed: game.takebacksUsed + 1,
    end: null,
    savedId: null,
  };
}

export function winnerResult(side: Side): GameResult {
  return side === 'white' ? '1-0' : '0-1';
}

/** The player gives up: the computer wins. */
export function resigned(game: ComputerGame): ComputerGame {
  return { ...game, end: { result: winnerResult(otherSide(game.color)), termination: 'resign' } };
}

/** Both agree to a draw (the computer accepted the player's offer). */
export function agreedDraw(game: ComputerGame): ComputerGame {
  return { ...game, end: { result: '1/2-1/2', termination: 'agreement' } };
}

export interface ClockTimes {
  white: number;
  black: number;
}

/**
 * Time left per side at the start of the current turn, from the recorded move times: each move
 * costs its time and earns the increment. Derived rather than stored, so takebacks restore the
 * clocks too. Null for untimed games.
 */
export function clockTimes(game: Pick<ComputerGame, 'clock' | 'moveTimes'>): ClockTimes | null {
  const tc = game.clock;
  if (!tc) return null;
  const left = { white: tc.initialMs, black: tc.initialMs };
  game.moveTimes.forEach((ms, ply) => {
    left[moverOf(ply)] += tc.incrementMs - ms;
  });
  return { white: Math.max(0, left.white), black: Math.max(0, left.black) };
}

/**
 * `side` ran out of time. The other side wins, unless it has only its king left and can never
 * mate, which makes it a draw.
 */
export function flagged(game: ComputerGame, side: Side): ComputerGame {
  const { chess } = replayMoves(START_FEN, game.moves);
  const winner = otherSide(side);
  const loneKing = !chess
    .board()
    .flat()
    .some((sq) => sq && sq.color === winner[0] && sq.type !== 'k');
  return { ...game, end: { result: loneKing ? '1/2-1/2' : winnerResult(winner), termination: 'timeout' } };
}

/** Whose turn it is after `moves`. */
export function sideToMove(moves: readonly string[]): Side {
  return moverOf(moves.length);
}

export type PlayerOutcome = 'win' | 'loss' | 'draw';

export function outcomeOf(game: ComputerGame): PlayerOutcome | null {
  if (!game.end) return null;
  if (game.end.result === '1/2-1/2') return 'draw';
  return game.end.result === winnerResult(game.color) ? 'win' : 'loss';
}

/** PGN for games.save; the server reads the result from the Result header. */
export function gamePgn(game: ComputerGame, myName: string, computerName: string): string {
  const date = new Date(game.startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return toPgn({
    initialFen: START_FEN,
    moves: game.moves,
    headers: {
      Event: 'Casual game vs computer',
      Site: 'Rok',
      Date: `${date.getUTCFullYear()}.${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())}`,
      White: game.color === 'white' ? myName : computerName,
      Black: game.color === 'black' ? myName : computerName,
      Result: game.end?.result ?? '*',
    },
  });
}
