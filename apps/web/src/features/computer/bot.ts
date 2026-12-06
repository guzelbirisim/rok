import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import type { ReplayStep, Side } from '@rok/rules';
import { fullMoves, type GameSummary, questStars } from '@rok/shared';
import type { PlayerOutcome } from './game';

/** One sentence per level for the bot picker: how it plays. */
export const BOT_BLURBS: Record<number, MessageDescriptor> = {
  1: msg`Just learned how the pieces move. Leaves things hanging a lot.`,
  2: msg`Knows the basics and sometimes forgets to defend.`,
  3: msg`Plays for fun. Grabs most free pieces, misses tricks.`,
  4: msg`Getting better. Spots simple forks and pins.`,
  5: msg`Plays solid moves and punishes loose pieces.`,
  6: msg`A strong club player. Few free gifts here.`,
  7: msg`Sees short tactics coming and rarely blunders.`,
  8: msg`Very hard to beat. Looks a few moves deep and hardly ever slips.`,
  9: msg`Full strength. Good luck!`,
};

export interface BotRecord {
  wins: number;
  /** Fewest of your own moves in a win, or null if never beaten. */
  bestMoves: number | null;
  /** Stars for that best win, by the Daily quest rule (fewer moves, more stars). */
  stars: number;
}

/**
 * Your record against each computer level from your saved games (newest first is fine).
 * Your moves in a game are the full moves played, the same count the quest uses.
 */
export function botRecords(games: readonly Pick<GameSummary, 'white' | 'black' | 'result' | 'moveCount'>[]): Map<number, BotRecord> {
  const out = new Map<number, BotRecord>();
  for (const g of games) {
    const botSide: Side | null = g.white.kind === 'ai' ? 'white' : g.black.kind === 'ai' ? 'black' : null;
    if (!botSide || !g.result) continue;
    const bot = botSide === 'white' ? g.white : g.black;
    if (bot.kind !== 'ai') continue;
    const won = g.result === (botSide === 'white' ? '0-1' : '1-0');
    const rec = out.get(bot.level) ?? { wins: 0, bestMoves: null, stars: 0 };
    if (won) {
      const moves = fullMoves(g.moveCount);
      rec.wins += 1;
      if (rec.bestMoves === null || moves < rec.bestMoves) rec.bestMoves = moves;
      rec.stars = Math.max(rec.stars, questStars('won', moves));
    }
    out.set(bot.level, rec);
  }
  return out;
}

/** "Not beaten yet.", "You beat it once, in 52 moves.", "You beat it 3 times. Best: 23 moves." */
export function recordLine(rec: BotRecord | undefined): MessageDescriptor {
  if (!rec || rec.wins === 0 || rec.bestMoves === null) return msg`Not beaten yet.`;
  const best = rec.bestMoves;
  if (rec.wins === 1) return msg`You beat it once, in ${plural(best, { one: '# move', other: '# moves' })}.`;
  const wins = rec.wins;
  return msg`You beat it ${wins} times. Best: ${plural(best, { one: '# move', other: '# moves' })}.`;
}

/** Comparable score (centipawns; mates far beyond any material), from the player's side. */
export type PlayerEval = number;

const MATE = 50_000;

/** Fill (0 to 100, more = better for you) and a plain-English caption for the "Who's better" bar. */
export function whosBetter(cp: PlayerEval | null): { pct: number; caption: MessageDescriptor } {
  if (cp === null) return { pct: 50, caption: msg`Checking the position...` };
  const pct = Math.round(50 + 50 * Math.tanh(cp / 500));
  const mine = cp > 0;
  const abs = Math.abs(cp);
  if (abs >= MATE) return { pct, caption: mine ? msg`You can force checkmate!` : msg`The bot can force checkmate` };
  if (abs <= 30) return { pct, caption: msg`About even` };
  if (abs <= 100) return { pct, caption: mine ? msg`About even, a little better for you` : msg`About even, a little better for the bot` };
  if (abs <= 300) return { pct, caption: mine ? msg`Better for you` : msg`Better for the bot` };
  return { pct, caption: mine ? msg`Much better for you` : msg`Much better for the bot` };
}

/** The computer takes a draw only when it isn't better itself, and not in the first 10 moves. */
export function botAcceptsDraw(cp: PlayerEval | null, plies: number): boolean {
  return cp !== null && plies >= 20 && cp >= -50;
}

const TOOK: Record<string, MessageDescriptor> = {
  p: msg`Took your pawn. Your move.`,
  n: msg`Took your knight. Your move.`,
  b: msg`Took your bishop. Your move.`,
  r: msg`Took your rook. Your move.`,
  q: msg`Took your queen. Your move.`,
};

/** What the bot says in its speech bubble, from the last move and the result. */
export function botLine({
  steps,
  color,
  outcome,
  captured,
}: {
  steps: readonly Pick<ReplayStep, 'san' | 'side' | 'captured' | 'check'>[];
  /** The player's color. */
  color: Side;
  outcome: PlayerOutcome | null;
  /** Piece letter the last move took (lowercase), if any. */
  captured?: string | null;
}): MessageDescriptor {
  if (outcome === 'win') return msg`Well played. You got me!`;
  if (outcome === 'loss') return msg`Good game! Want another?`;
  if (outcome === 'draw') return msg`A draw. Fair enough!`;
  const last = steps[steps.length - 1];
  if (!last) return color === 'white' ? msg`You go first. Good luck!` : msg`I'll go first.`;
  if (last.side === color) {
    if (last.check) return msg`Whoa, check! Let me think.`;
    if (last.captured) return msg`Ouch. Let me think.`;
    return msg`Hmm, let me think...`;
  }
  if (last.check) return msg`Check! Your move.`;
  if (last.san.startsWith('O-O')) return msg`Tucking my king away. Your move.`;
  if (last.san.includes('=')) return msg`A new queen for me! Your move.`;
  if (last.captured) return (captured ? TOOK[captured] : undefined) ?? msg`Took that one. Your move.`;
  return msg`Your move.`;
}
