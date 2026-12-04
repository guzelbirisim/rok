import type { SessionView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { DoorOpenIcon, FilmIcon, RotateCcwIcon, SearchIcon, TrophyIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect } from 'react';
import { toast } from 'sonner';
import type { IllustrationName } from '@/assets/illustrations';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Celebration } from '@/ui/kit/Celebration';
import type { TermId } from '@/ui/kit/glossary';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Illustration } from '@/ui/kit/Illustration';
import { Term } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { modeInfo, withModeUi } from '../modes/registry';
import { outcomeFor, reasonText, type ViewerOutcome } from './outcome';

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
      onClick={() => rematch.mutate({ id: session.id })}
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
          <Button asChild variant="secondary" size={size}>
            <HrefLink href={`/games/${gameId}/review`}>
              <SearchIcon /> Review
            </HrefLink>
          </Button>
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
  onDismiss: () => void;
  onLeave: () => void;
}

/** End of game: a big moment when it just happened (confetti or a sad face), then a calm summary bar. */
export function ResultPanel({ session, justEnded, onDismiss, onLeave }: ResultPanelProps) {
  const outcome = outcomeFor(session);
  useEffect(() => {
    if (justEnded && outcome === 'loss') playSound('lose');
  }, [justEnded, outcome]);
  if (!outcome || !session.result) return null;

  const title = headline(session, outcome);
  const reason = (
    <ReasonLine
      reason={session.result.kind === 'aborted' ? 'aborted' : session.result.reason}
      modeReasons={modeInfo(session.mode).reasons}
    />
  );
  const actions = <ResultActions session={session} onLeave={onLeave} />;

  return (
    <>
      <Celebration show={justEnded && outcome === 'win'} title={title} subtitle={reason} actions={actions} onDismiss={onDismiss} />
      <AnimatePresence>
        {justEnded && outcome !== 'win' && (
          <Moment illustration={HEADLINES[outcome].illustration} title={title} subtitle={reason} onDismiss={onDismiss}>
            {actions}
          </Moment>
        )}
      </AnimatePresence>
      {/* The calm summary sits where the game's buttons were: under the board, or in the right column. */}
      <Panel className="flex w-full flex-col items-center gap-2.5 p-3">
        <span className="flex items-center gap-2.5 self-stretch">
          <Illustration name={HEADLINES[outcome].illustration} className="size-10" />
          <span className="flex min-w-0 flex-col">
            <span className="arcade-title truncate text-xl leading-tight">{title}</span>
            <span className="text-sm font-semibold text-muted-foreground">{reason}</span>
          </span>
        </span>
        <ResultActions session={session} onLeave={onLeave} size="sm" />
      </Panel>
    </>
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

/** A gentle overlay for losses, draws and aborts: a wobbly illustration instead of confetti. */
function Moment({
  illustration,
  title,
  subtitle,
  onDismiss,
  children,
}: {
  illustration: IllustrationName;
  title: string;
  subtitle: ReactNode;
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <motion.div
      role="dialog"
      aria-label={title}
      className="fixed inset-0 z-40 grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <motion.div
        className="arcade-panel flex w-full max-w-sm flex-col items-center gap-2 p-6 text-center"
        initial={{ y: 30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      >
        <motion.div animate={{ rotate: [0, -8, 8, -4, 0] }} transition={{ duration: 1.2, delay: 0.2 }}>
          <Illustration name={illustration} className="size-24" />
        </motion.div>
        <h2 className="arcade-title text-3xl">{title}</h2>
        <p className="text-muted-foreground">{subtitle}</p>
        <div className="mt-2">{children}</div>
      </motion.div>
    </motion.div>
  );
}
