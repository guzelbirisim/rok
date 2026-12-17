import { Trans } from '@lingui/react/macro';
import { cn } from '@/lib/utils';

/** What the viewer has to do now: move, or (a Hand and brain brain) pick the piece type. */
export type TurnKind = 'move' | 'pick';

/** The viewer's turn: what to do, and `key`, which changes each time the cue should play again. */
export interface TurnCue {
  kind: TurnKind;
  key: number;
}

/**
 * Someone else's turn on a card with an ink edge (`data-active`): a thin light outline, no glow. Lime only
 * ever means it's the viewer's turn.
 */
export const TURN_OTHER_CARD = 'data-active:shadow-[0_4px_0_var(--ink),0_0_0_2px_rgb(255_255_255/0.55)]';

/** The lime glow around the viewer's card on their turn, with its ink edge. */
export const TURN_CUE_GLOW =
  'shadow-[0_4px_0_var(--ink),0_0_0_3px_var(--primary),0_0_28px_color-mix(in_oklab,var(--primary)_55%,transparent)]';

/**
 * The viewer's own card on their turn: solid lime with ink text, a running clock in ink, and one pulse
 * each time the cue plays (`key` alternates two names of the same animation, which replays it). Draw
 * `<TurnCueRing>` inside it too.
 */
export function turnCueCard(cue: TurnCue): string {
  return cn(
    'relative border-ink bg-primary text-ink',
    // Second lines and a running clock keep their contrast on lime; a low clock stays red.
    '[&_.text-muted-foreground]:text-ink/75 [&_[data-running]:not([data-low])]:bg-ink [&_[data-running]:not([data-low])]:text-primary',
    cue.key % 2 ? 'animate-turn-pulse' : 'animate-turn-pulse-again',
  );
}

/**
 * The ring that spreads out from the viewer's card when the cue plays. Its card needs `relative`. The ring is
 * an outline on a box the card's size: outlines never make a scroll container scroll, a bigger box would.
 */
export function TurnCueRing({ cue }: { cue: TurnCue }) {
  return (
    <span
      key={cue.key}
      aria-hidden
      className="pointer-events-none absolute inset-0 animate-turn-ring rounded-[inherit] outline-3 outline-primary"
    />
  );
}

/** "Your move", or "Pick a piece" for a Hand and brain brain. */
export function TurnCueText({ kind }: { kind: TurnKind }) {
  return kind === 'pick' ? <Trans>Pick a piece</Trans> : <Trans>Your move</Trans>;
}

/**
 * The board's edge on the viewer's side turns lime on their turn. Put it in a `relative` box
 * the size of the board.
 */
export function TurnCueEdge({ cue, flipped, className }: { cue: TurnCue | null; flipped?: boolean; className?: string }) {
  if (!cue) return null;
  return (
    <span
      key={cue.key}
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-x-[3%] z-10 h-2 animate-in rounded-b-[14px] bg-primary duration-300 fade-in-0',
        flipped ? 'top-0 rotate-180' : 'bottom-0',
        'shadow-[0_8px_26px_-2px_color-mix(in_oklab,var(--primary)_75%,transparent)]',
        className,
      )}
    />
  );
}
