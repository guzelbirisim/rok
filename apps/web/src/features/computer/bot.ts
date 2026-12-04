import type { ReplayStep, Side } from '@rok/rules';
import { fullMoves, type GameSummary, questStars } from '@rok/shared';
import type { PlayerOutcome } from './game';

/** One sentence per level for the bot picker: how it plays. */
export const BOT_BLURBS: Record<number, string> = {
  1: 'Just learned how the pieces move. Leaves things hanging a lot.',
  2: 'Knows the basics and sometimes forgets to defend.',
  3: 'Plays for fun. Takes free pieces, misses tricks.',
  4: 'Getting better. Spots simple forks and pins.',
  5: 'Plays solid moves and punishes loose pieces.',
  6: 'A strong club player. Few free gifts here.',
  7: 'Tournament strength. Calculates deep lines.',
  8: 'Full strength. Good luck!',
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
export function recordLine(rec: BotRecord | undefined): string {
  if (!rec || rec.wins === 0 || rec.bestMoves === null) return 'Not beaten yet.';
  if (rec.wins === 1) return `You beat it once, in ${rec.bestMoves} moves.`;
  return `You beat it ${rec.wins} times. Best: ${rec.bestMoves} moves.`;
}

/** Comparable score (centipawns; mates far beyond any material), from the player's side. */
export type PlayerEval = number;

const MATE = 50_000;

/** Fill (0 to 100, more = better for you) and a plain-English caption for the "Who's better" bar. */
export function whosBetter(cp: PlayerEval | null): { pct: number; caption: string } {
  if (cp === null) return { pct: 50, caption: 'Checking the position...' };
  const pct = Math.round(50 + 50 * Math.tanh(cp / 500));
  const who = cp > 0 ? 'you' : 'the bot';
  const abs = Math.abs(cp);
  if (abs >= MATE) return { pct, caption: cp > 0 ? 'You can force checkmate!' : 'The bot can force checkmate' };
  if (abs <= 30) return { pct, caption: 'About even' };
  if (abs <= 100) return { pct, caption: `About even, a little better for ${who}` };
  if (abs <= 300) return { pct, caption: `Better for ${who}` };
  return { pct, caption: `Much better for ${who}` };
}

/** The computer takes a draw only when it isn't better itself, and not in the first 10 moves. */
export function botAcceptsDraw(cp: PlayerEval | null, plies: number): boolean {
  return cp !== null && plies >= 20 && cp >= -50;
}

const PIECE_NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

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
}): string {
  if (outcome === 'win') return 'Well played. You got me!';
  if (outcome === 'loss') return 'Good game! Want another?';
  if (outcome === 'draw') return 'A draw. Fair enough!';
  const last = steps[steps.length - 1];
  if (!last) return color === 'white' ? 'You go first. Good luck!' : "I'll go first.";
  if (last.side === color) {
    if (last.check) return 'Whoa, check! Let me think.';
    if (last.captured) return 'Ouch. Let me think.';
    return 'Hmm, let me think...';
  }
  if (last.check) return 'Check! Your move.';
  if (last.san.startsWith('O-O')) return 'Tucking my king away. Your move.';
  if (last.san.includes('=')) return 'A new queen for me! Your move.';
  if (last.captured) {
    const piece = captured ? PIECE_NAMES[captured] : null;
    return piece ? `Took your ${piece}. Your move.` : 'Took that one. Your move.';
  }
  return 'Your move.';
}
