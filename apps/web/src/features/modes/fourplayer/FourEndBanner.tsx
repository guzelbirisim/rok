import { useLingui } from '@lingui/react/macro';
import { fourPlayer } from '@rok/rules';
import type { FourArmy, FourOutcomeView, FourPlayerState, FourVariant } from '@rok/shared';
import { type CSSProperties, useMemo } from 'react';
import { FourPieceArt } from '@/boards/FourPlayerBoard';
import { ARMY_COLORS } from '@/boards/fourPlayerGeometry';
import { cn } from '@/lib/utils';
import { ARMY_NAMES, TEAM_NAMES } from './names';

export interface FourEndBannerProps {
  variant: FourVariant;
  outcome: FourOutcomeView;
  players: Record<FourArmy, Pick<FourPlayerState, 'points'>>;
  /** Picture-in-picture: two short lines, no king. */
  compact?: boolean;
  className?: string;
}

/**
 * Why the game is over, for players, spectators and replays alike: which king fell and how ("Blue is
 * checkmated"), then who won ("Red + Yellow win!"). In Teams one fallen king ends the game for all four.
 */
export function FourEndBanner({ variant, outcome, players, compact = false, className }: FourEndBannerProps) {
  const { t, i18n } = useLingui();
  const list = useMemo(() => new Intl.ListFormat(i18n.locale, { type: 'conjunction' }), [i18n.locale]);
  const fallen = outcome.loser ? t(ARMY_NAMES[outcome.loser]) : '';
  const winners = list.format(outcome.winners.map((army) => t(ARMY_NAMES[army])));

  let why: string;
  switch (outcome.reason) {
    case 'checkmate':
      why = t`${fallen} is checkmated`;
      break;
    case 'stalemate':
      why = t`${fallen} has no legal move but isn't in check`;
      break;
    case 'king-captured':
      why = t`${fallen} lost their king`;
      break;
    case 'resign':
      why = t`${fallen} resigned`;
      break;
    case 'timeout':
      why = t`${fallen} ran out of time`;
      break;
    case 'abandoned':
      why = t`${fallen} left the game`;
      break;
    case 'claim':
      why = t`${winners} claimed the win: nobody could catch up`;
      break;
    case 'threefold':
      why = t`The same position came up three times`;
      break;
    case 'fifty-move':
      why = t`50 moves in a row without a capture or a pawn move`;
      break;
    case 'insufficient':
      why = t`Not enough pieces left to checkmate anyone`;
      break;
  }
  // FFA can end on a player's fall with nobody left to fall after them: no loser to name then.
  if (!outcome.loser && ['checkmate', 'stalemate', 'king-captured', 'resign', 'timeout', 'abandoned'].includes(outcome.reason))
    why = t`Only one player is left`;

  let result: string;
  if (variant === 'teams') {
    const first = outcome.winners[0];
    const team = first ? t(TEAM_NAMES[fourPlayer.teamOf(first)]!) : '';
    result = outcome.draw ? t`It's a draw.` : t`${team} win the game!`;
  } else {
    const points = outcome.winners[0] ? players[outcome.winners[0]].points : 0;
    result = outcome.draw
      ? t`Everyone ties on ${points} points.`
      : outcome.winners.length > 1
        ? t`${winners} tie for first with ${points} points!`
        : t`${winners} wins with ${points} points!`;
  }

  if (compact)
    return (
      <p role="status" className={cn('text-xs leading-tight font-bold', className)}>
        {why}. <span className="text-muted-foreground">{result}</span>
      </p>
    );
  return (
    <div
      role="status"
      style={outcome.loser ? ({ '--army': ARMY_COLORS[outcome.loser] } as CSSProperties) : undefined}
      className={cn(
        'flex min-w-0 items-center gap-2.5 rounded-2xl border-3 border-ink px-3 py-1.5 shadow-[0_3px_0_var(--ink)] animate-title-slam',
        outcome.loser ? 'bg-[color-mix(in_oklab,var(--army)_28%,var(--card))]' : 'bg-card',
        className,
      )}
    >
      {outcome.loser && (
        <span className="relative size-8 shrink-0 rounded-lg bg-destructive/30 p-0.5 ring-2 ring-destructive" aria-hidden>
          <FourPieceArt army={outcome.loser} type="k" />
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className="font-display text-sm leading-tight font-bold">{why}</span>
        <span className="text-xs leading-tight font-bold text-muted-foreground">{result}</span>
      </span>
    </div>
  );
}
