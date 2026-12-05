import type { SessionView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { DoorOpenIcon, FilmIcon, RotateCcwIcon, SearchIcon, TrophyIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useContext, useEffect } from 'react';
import { toast } from 'sonner';
import type { IllustrationName } from '@/assets/illustrations';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { useCelebration } from '@/ui/kit/Celebration';
import { Chip } from '@/ui/kit/Chip';
import type { TermId } from '@/ui/kit/glossary';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Illustration } from '@/ui/kit/Illustration';
import { Term } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { modeInfo, withModeUi } from '../modes/registry';
import { FinalPauseContext } from './finalPause';
import { outcomeFor, reasonText, type ViewerOutcome } from './outcome';
import { useSeatContext } from './Seat';

const HEADLINES: Record<ViewerOutcome, { title: string; illustration: IllustrationName }> = {
  win: { title: 'You won!', illustration: 'trophy' },
  loss: { title: 'So close!', illustration: 'dizzyFace' },
  draw: { title: "It's a draw", illustration: 'handshake' },
  aborted: { title: 'Game aborted', illustration: 'ghost' },
  watched: { title: 'Game over', illustration: 'crown' },
};

/** Winner names for spectators, from the winning teams' seats. */
function winnerNames(session: SessionView): string {
  const names = session.seats.filter((s) => session.result?.winners.includes(s.team) && s.user).map((s) => s.user!.name);
  return [...new Set(names)].join(' & ');
}

function headline(session: SessionView, outcome: ViewerOutcome): string {
  if (outcome === 'watched' && session.result?.kind === 'win') return `${winnerNames(session)} won`;
  if (outcome === 'watched' && session.result?.kind === 'draw') return "It's a draw";
  return HEADLINES[outcome].title;
}

type ActionSize = 'sm' | 'md';

/** The rematch button in its current state: ask, waiting, accept, or gone. */
function RematchButton({ session, size }: { session: SessionView; size: ActionSize }) {
  const trpc = useTRPC();
  const me = useUser();
  const rematch = useMutation(trpc.sessions.rematch.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const { requestedBy, left } = session.rematch;
  if (session.yourSeats.length === 0 || session.tournamentId) return null;
  if (left.length > 0) {
    return (
      <Button variant="secondary" size={size} disabled>
        <DoorOpenIcon /> {left.includes(me.id) ? 'You left' : 'They left'}
      </Button>
    );
  }
  const asked = requestedBy.includes(me.id);
  const theyAsked = requestedBy.some((id) => id !== me.id);
  if (asked) {
    return (
      <Button variant="secondary" size={size} disabled>
        <RotateCcwIcon className="animate-spin [animation-duration:2s]" /> Waiting…
      </Button>
    );
  }
  return (
    <Button
      size={size}
      variant={theyAsked ? 'primary' : 'accent'}
      className={theyAsked ? 'animate-wiggle' : undefined}
      disabled={rematch.isPending}
      onClick={() => {
        track('rematch', { action: theyAsked ? 'accepted' : 'offered', mode: session.mode });
        rematch.mutate({ id: session.id });
      }}
    >
      <RotateCcwIcon /> {theyAsked ? 'Rematch? Yes!' : 'Rematch'}
    </Button>
  );
}

function ResultActions({ session, onLeave, size = 'md' }: { session: SessionView; onLeave: () => void; size?: ActionSize }) {
  const ui = modeInfo(session.mode);
  const gameId = ui.replays === false ? undefined : session.gameIds[0];
  const rematch = withModeUi(session, (mode, s) => mode.canRematch?.(s) ?? true);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3">
      {rematch && <RematchButton session={session} size={size} />}
      {session.tournamentId && (
        <Button asChild variant="accent" size={size}>
          <HrefLink href={`/tournaments/${session.tournamentId}`}>
            <TrophyIcon /> Back to tournament
          </HrefLink>
        </Button>
      )}
      {gameId && (
        <>
          <Button asChild variant="secondary" size={size}>
            <HrefLink href={`/games/${gameId}`}>
              <FilmIcon /> Replay
            </HrefLink>
          </Button>
          {/* The engine review reads plain chess: modes with their own replay screen have none, unless their records stay chess. */}
          {(!ui.ReplayView || ui.reviews) && (
            <Button asChild variant="secondary" size={size}>
              <HrefLink href={`/games/${gameId}/review`}>
                <SearchIcon /> Review
              </HrefLink>
            </Button>
          )}
        </>
      )}
      <Button variant="quiet" size={size} onClick={onLeave}>
        <DoorOpenIcon /> Lobby
      </Button>
    </div>
  );
}

export interface ResultPanelProps {
  session: SessionView;
  /** True when the game ended while this screen was open: celebrate. False when opened afterwards. */
  justEnded: boolean;
  onLeave: () => void;
}

/**
 * End of game, where the game's buttons were (under the board, or in the right column), so the final
 * position stays in view. When it just happened it pops in with confetti or a wobbly sad face.
 */
export function ResultPanel({ session, justEnded, onLeave }: ResultPanelProps) {
  const outcome = outcomeFor(session);
  const reduced = useReducedMotion();
  const moment = justEnded && !reduced;
  useCelebration(justEnded && outcome === 'win');
  useEffect(() => {
    if (justEnded && outcome === 'loss') playSound('lose');
  }, [justEnded, outcome]);
  if (!outcome || !session.result) return null;

  return (
    <motion.div
      className="w-full"
      initial={moment ? { scale: 0.9, y: 16, opacity: 0 } : false}
      animate={{ scale: 1, y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
    >
      <Panel glow={justEnded && outcome === 'win' ? 'primary' : undefined} className="flex w-full flex-col items-center gap-2.5 p-3">
        <span className="flex items-center gap-2.5 self-stretch">
          <motion.span
            className="shrink-0"
            animate={moment && outcome !== 'win' ? { rotate: [0, -8, 8, -4, 0] } : undefined}
            transition={{ duration: 1.2, delay: 0.2 }}
          >
            <Illustration name={HEADLINES[outcome].illustration} className="size-10" />
          </motion.span>
          <span className="flex min-w-0 flex-col">
            <span className={cn('arcade-title truncate text-xl leading-tight', justEnded && 'animate-title-slam')}>
              {headline(session, outcome)}
            </span>
            <span className="text-sm font-semibold text-muted-foreground">
              <ReasonLine
                reason={session.result.kind === 'aborted' ? 'aborted' : session.result.reason}
                modeReasons={modeInfo(session.mode).reasons}
              />
            </span>
          </span>
        </span>
        <ResultActions session={session} onLeave={onLeave} size="sm" />
      </Panel>
    </motion.div>
  );
}

const CHIP_TINT = { win: 'primary', loss: 'danger', draw: 'star', aborted: undefined, watched: 'accent' } as const;

/**
 * Picture-in-picture: the result as one chip, for the column beside the board. Shows once the final
 * position has had its moment.
 */
export function CompactResult() {
  const { session } = useSeatContext();
  const pausing = useContext(FinalPauseContext);
  const outcome = outcomeFor(session);
  if (!outcome || pausing) return null;
  return (
    <Chip role="status" tint={CHIP_TINT[outcome]} className="max-w-full self-center shadow-[0_3px_0_var(--ink)]">
      <span className="truncate">{headline(session, outcome)}</span>
    </Chip>
  );
}

/** Which words of a reason line are chess terms a beginner can tap: [glossary id, the words to underline]. */
const REASON_TERMS: Partial<Record<string, [TermId, string]>> = {
  checkmate: ['checkmate', 'checkmate'],
  resign: ['resign', 'resignation'],
  timeout: ['flag', 'time'],
  agreement: ['draw', 'agreement'],
  stalemate: ['stalemate', 'stalemate'],
  insufficient: ['material', 'insufficient material'],
  aborted: ['abort', 'before it really started'],
};

/** "by checkmate" with the chess word explained on tap. */
function ReasonLine({ reason, modeReasons }: { reason: string; modeReasons?: Readonly<Record<string, string>> }) {
  const text = reasonText(reason, modeReasons);
  const term = REASON_TERMS[reason];
  const at = term ? text.indexOf(term[1]) : -1;
  if (!term || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <Term id={term[0]}>{term[1]}</Term>
      {text.slice(at + term[1].length)}
    </>
  );
}
