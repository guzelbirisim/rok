import { otherSide, positionOutcome, replayMoves, type Side, START_FEN, toPgn } from '@chessdc/rules';
import type { GameResult, Termination } from '@chessdc/shared';
// Relative, not '@/': the pure helpers here are unit-tested without the app's path alias.
import { localStore } from '../../lib/storage';

export interface ComputerSettings {
  level: number;
  color: Side | 'random';
  hints: boolean;
  takebacks: boolean;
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

export const DEFAULT_SETTINGS: ComputerSettings = { level: 2, color: 'white', hints: true, takebacks: true };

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
  return { ...DEFAULT_SETTINGS, ...s };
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

export function winnerResult(side: Side): GameResult {
  return side === 'white' ? '1-0' : '0-1';
}

/** The player gives up: the computer wins. */
export function resigned(game: ComputerGame): ComputerGame {
  return { ...game, end: { result: winnerResult(otherSide(game.color)), termination: 'resign' } };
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
      Site: 'chessdc',
      Date: `${date.getUTCFullYear()}.${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())}`,
      White: game.color === 'white' ? myName : computerName,
      Black: game.color === 'black' ? myName : computerName,
      Result: game.end?.result ?? '*',
    },
  });
}
