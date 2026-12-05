import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { replayMoves, toPgn } from '@rok/rules';
import { type GameRecord, playerName } from '@rok/shared';

export interface ReplayFrame {
  fen: string;
  lastMove: { from: string; to: string } | null;
}

export interface Replay {
  /** frames[0] is the start position; frames[i + 1] follows sans[i]. */
  frames: ReplayFrame[];
  sans: string[];
  /** The first move is Black's (custom start position). */
  blackFirst: boolean;
  firstMoveNumber: number;
}

export function buildReplay(game: Pick<GameRecord, 'initialFen' | 'moves'>): Replay {
  const { steps } = replayMoves(game.initialFen, game.moves);
  const [, turn, , , , fullmove] = game.initialFen.split(' ');
  return {
    frames: [{ fen: game.initialFen, lastMove: null }, ...steps.map((s) => ({ fen: s.fen, lastMove: { from: s.from, to: s.to } }))],
    sans: steps.map((s) => s.san),
    blackFirst: turn === 'b',
    firstMoveNumber: Number(fullmove) || 1,
  };
}

const PGN_TERMINATION: Partial<Record<GameRecord['termination'], string>> = {
  timeout: 'Time forfeit',
  abandoned: 'Abandoned',
};

function pgnDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** Standard PGN with the usual Seven Tag Roster plus time control and termination. */
export function gamePgn(game: GameRecord, siteUrl: string): string {
  const headers: Record<string, string> = {
    Event: game.origin === 'import' ? 'Imported game' : 'Rok game',
    Site: game.source?.url ?? siteUrl,
    Date: pgnDate(game.createdAt),
    White: playerName(game.white),
    Black: playerName(game.black),
    Result: game.result ?? '*',
  };
  if (game.timeControl) headers.TimeControl = `${game.timeControl.initialMs / 1000}+${game.timeControl.incrementMs / 1000}`;
  headers.Termination = PGN_TERMINATION[game.termination] ?? (game.result ? 'Normal' : 'Unterminated');
  return toPgn({ initialFen: game.initialFen, moves: game.moves, headers });
}

/** File name for a downloaded PGN: "alice-vs-bob-2026-12-03.pgn". */
export function pgnFileName(game: GameRecord): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'player';
  const date = new Date(game.endedAt).toISOString().slice(0, 10);
  return `${slug(playerName(game.white))}-vs-${slug(playerName(game.black))}-${date}.pgn`;
}

/** Where a key press moves the replay cursor (-1 = start position); null = not a replay key. */
export function stepForKey(key: string, current: number, last: number): number | null {
  switch (key) {
    case 'ArrowLeft':
      return Math.max(-1, current - 1);
    case 'ArrowRight':
      return Math.min(last, current + 1);
    case 'ArrowUp':
    case 'Home':
      return -1;
    case 'ArrowDown':
    case 'End':
      return last;
    default:
      return null;
  }
}

export interface KeyContext {
  /** Focus is on a button, link or other control that reacts to Space/Enter itself. */
  interactive: boolean;
  /** Focus is in a text field. */
  typing: boolean;
  /** Ctrl, Alt or Meta is held. */
  modified: boolean;
  /** Something else already handled the event. */
  handled: boolean;
}

export type ReplayKeyAction = { kind: 'toggle' } | { kind: 'flip' } | { kind: 'speed'; step: 1 | -1 } | { kind: 'go'; index: number };

/** Autoplay speeds, slowest first. */
export const REPLAY_SPEEDS = [0.5, 1, 2, 4] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

/** The speed one step faster (1) or slower (-1), staying at the ends. */
export function stepSpeed(speed: ReplaySpeed, step: 1 | -1): ReplaySpeed {
  const i = REPLAY_SPEEDS.indexOf(speed) + step;
  return REPLAY_SPEEDS[Math.max(0, Math.min(REPLAY_SPEEDS.length - 1, i))]!;
}

/** What a key press does in the replay; null = leave the event alone. */
export function replayKeyAction(key: string, current: number, last: number, ctx: KeyContext): ReplayKeyAction | null {
  if (ctx.handled || ctx.modified || ctx.typing) return null;
  if (key === ' ') return ctx.interactive ? null : { kind: 'toggle' };
  if (key === 'f' || key === 'F') return { kind: 'flip' };
  if (key === '+' || key === '=') return { kind: 'speed', step: 1 };
  if (key === '-' || key === '_') return { kind: 'speed', step: -1 };
  const index = stepForKey(key, current, last);
  return index === null ? null : { kind: 'go', index };
}

/** Glossary term naming how a game ended, for a "How it ended" line; null when there's nothing to explain. */
export function endingTerm(
  game: Pick<GameRecord, 'result' | 'termination'>,
): { id: 'checkmate' | 'stalemate' | 'resign' | 'flag' | 'draw' | 'abort'; word: MessageDescriptor } | null {
  switch (game.termination) {
    case 'checkmate':
      return { id: 'checkmate', word: msg({ message: 'checkmate', context: 'ended by' }) };
    case 'stalemate':
      return { id: 'stalemate', word: msg({ message: 'stalemate', context: 'ended by' }) };
    case 'resign':
      return { id: 'resign', word: msg({ message: 'resigning', context: 'ended by' }) };
    case 'timeout':
      return game.result === '1/2-1/2'
        ? { id: 'draw', word: msg({ message: 'a draw', context: 'ended by' }) }
        : { id: 'flag', word: msg({ message: 'running out of time', context: 'ended by' }) };
    case 'aborted':
      return { id: 'abort', word: msg({ message: 'aborting', context: 'ended by' }) };
    case 'agreement':
    case 'threefold':
    case 'fifty-move':
    case 'insufficient':
      return { id: 'draw', word: msg({ message: 'a draw', context: 'ended by' }) };
    default:
      return null;
  }
}
