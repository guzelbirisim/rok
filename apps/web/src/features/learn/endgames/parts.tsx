import { uciToMove } from '@rok/rules';
import type { EndgameReplyView } from '@rok/shared';
import { Chess } from 'chess.js';
import { Shield, ShieldHalf } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import type { EndgameEnd } from './endgameRules';

/** Board space other rows need around the board, as in the lessons; almost none in picture-in-picture. */
export function useBoardReserve(): number {
  return useIsCompact() ? 16 : 150;
}

/** The FEN after a UCI move, plus its SAN; null for a move that doesn't fit the position. */
export function playHint(fen: string, uci: string | null): { fen: string; san: string } | null {
  if (!uci) return null;
  try {
    const move = new Chess(fen).move(uciToMove(uci));
    return { fen: move.after, san: move.san };
  } catch {
    return null;
  }
}

/** "Perfect defense" or "Strong defense" (spec, Endgames): who is defending against the player. */
export function DefenseCard({ defense }: { defense: EndgameReplyView['defense'] | null }) {
  const strong = defense === 'strong';
  const Icon = strong ? ShieldHalf : Shield;
  return (
    <Panel glow="orange" className="flex items-start gap-3 p-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-candy-orange" aria-hidden />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="arcade-label flex items-center gap-1.5 text-sm">
          {strong ? 'Strong defense' : 'Perfect defense'}
          <InfoHint title={strong ? 'Strong defense' : 'Perfect defense'}>
            {strong
              ? 'The tablebase is out of reach right now, so the chess engine defends. It is very strong but not perfect.'
              : 'For these positions the result with best play is known exactly, and the bot always picks the toughest defense.'}
          </InfoHint>
        </span>
        <span className="text-xs font-bold text-muted-foreground">
          {strong
            ? 'The engine defends. Very strong, not quite perfect.'
            : 'The bot plays the best defense in every position. Only correct technique wins.'}
        </span>
      </div>
    </Panel>
  );
}

/** The coach's line once a run ended, lime for a win and pink for a miss. */
export function EndLine({ end }: { end: EndgameEnd }) {
  return <p className={cn('mt-2 border-t-2 border-ink/40 pt-2', end.won ? 'text-primary' : 'text-pink')}>{end.text}</p>;
}
